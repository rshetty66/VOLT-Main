# SAP S/4HANA — full source schema reference
# connector: CONN-S4HANA | status: MOCK | pattern: API_PULL | direction: INBOUND | auth: OAuth2 client credentials (OData)

Source: SAP S/4HANA (on-prem / RISE), exposed via OData CDS views (API_PULL). Types are SAP ABAP-native.

## Module: FI-GL (General Ledger)
### ACDOCA
- grain: one row per universal journal entry line (all ledgers, all account assignment objects)
- fsdm_anchor: fct_journal
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| RCLNT | MANDT C(3) | N | PK | n_tenant_sk | client |
| RLDNR | CHAR(2) | N | PK | n_ledger_sk | leading ledger (0L etc.) |
| AWORG | CHAR(10) | N | PK | n_source_sys_sk | origin (logical system / org ref) |
| DOCNR | CHAR(16) | N | PK | n_doc_no | accounting document number |
| DOCLN | CHAR(6) | N | PK | n_doc_line | 6-char line item (000001...) |
| KTOPL | CHAR(2) | N | | n_coa_sk | operative chart of accounts |
| KTOSL | CHAR(2) | Y | | unmapped | account assignment object control |
| BUZEI | NUMC(3) | N | | n_legacy_line | legacy line number |
| BSTAT | CHAR(1) | N | | n_doc_status_sk | document status |
| STGRD | CHAR(1) | Y | | unmapped | reason for reversal |
| XSTOV | CHAR(1) | Y | | unmapped | reversal flag |
| AUGBL | CHAR(10) | Y | | n_clearing_doc | clearing document |
| AUGDT | DATS(8) | Y | | d_clearing_date | clearing date |
| BLDAT | DATS(8) | N | | d_doc_date | document date |
| BUDAT | DATS(8) | N | | d_posting_date | posting date |
| MONAT | NUMC(2) | N | | n_fisc_period | posting period |
| GJAHR | NUMC(4) | N | | n_fisc_year | fiscal year |
| POPER | NUMC(2) | Y | | n_fisc_period | alt period field |
| XBLNR | CHAR(16) | Y | | n_ref_doc_no | reference document number |
| REBZG | CHAR(10) | Y | | n_invoice_doc | number of the invoice the transaction belongs to |
| REBZJ | NUMC(4) | Y | | unmapped | fiscal year of invoice |
| REBZT | CHAR(1) | Y | | unmapped | line item within invoice |
| ZUONR | CHAR(18) | Y | | n_assignment | assignment number |
| XREF1 | CHAR(12) | Y | | unmapped | reference key 1 |
| XREF2 | CHAR(12) | Y | | unmapped | reference key 2 |
| XREF3 | CHAR(20) | Y | | unmapped | reference key 3 |
| USNAM | CHAR(12) | Y | | n_user_sk | user name |
| XUSVR | CHAR(1) | Y | | unmapped | flag: user is administrator |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp of record |
| TCURR | CUKY C(5) | N | | n_doc_crcy_sk | document currency |
| TWAER | CUKY C(5) | Y | | n_ctr_crcy_sk | control currency |
| WRBTR | CURR(13,2) | N | | n_amount_doc_ccy | amount in document currency (signed) |
| DMBTR | CURR(13,2) | N | | n_amount_func_ccy | amount in functional/company code currency |
| DMBE2 | CURR(13,2) | Y | | n_amount_glob_ccy_2 | amount in 2nd local currency |
| DMBE3 | CURR(13,2) | Y | | n_amount_glob_ccy_3 | amount in 3rd local currency |
| DMBTL | CURR(13,2) | Y | | unmapped | total amount line item |
| WMWST | CURR(13,2) | Y | | n_tax_amount_doc_ccy | tax amount doc currency |
| MWSTS | CURR(13,2) | Y | | unmapped | tax amount in local currency |
| KZWBT | CURR(13,2) | Y | | unmapped | base amount for cash discount |
| MENGE | QUAN(13,3) | Y | | n_quantity | quantity |
| MEINS | UNIT C(3) | Y | | n_uom_sk | base unit of measure |
| PERIV | CHAR(2) | Y | | unmapped | exchange rate type |
| HKONT | CHAR(10) | N | FK(SKA1) | n_gl_account_sk | G/L account number |
| SHKZG | CHAR(1) | N | | n_dr_cr_flag | debit/credit indicator (derived: sign of WRBTR) |
| KOKRS | CHAR(4) | Y | FK(CSKS) | n_controlling_area_sk | controlling area |
| KOSTL | CHAR(10) | Y | | n_cost_center_sk | cost center |
| PRCTR | CHAR(10) | Y | | n_profit_center_sk | profit center |
| SEGMENT | CHAR(10) | Y | | n_segment_sk | segment |
| PART_SEGMENT | CHAR(10) | Y | | unmapped | partner segment |
| AUFNR | CHAR(12) | Y | FK(COBK) | n_order_sk | order number (CO order) |
| POSID | CHAR(24) | Y | | n_wbs_sk | WBS element (external) |
| PSPNR | NUMC(8) | Y | | n_wbs_internal_sk | WBS element internal |
| PROJK | CHAR(24) | Y | | n_project_sk | project definition |
| LIFNR | CHAR(10) | Y | FK(LFA1) | n_vendor_sk | vendor account number |
| KUNNR | CHAR(10) | Y | FK(KNA1) | n_customer_sk | customer account number |
| MATNR | CHAR(18) | Y | FK(MARA) | n_material_sk | material number |
| WERKS | CHAR(4) | Y | FK(T001W) | n_plant_sk | plant |
| LGORT | CHAR(3) | Y | | n_storage_loc_sk | storage location |
| CHARG | CHAR(10) | Y | | n_batch_sk | batch number |
| SOBKZ | CHAR(1) | Y | | unmapped | special stock indicator |
| KDAUF | CHAR(10) | Y | | n_sales_order_sk | sales order number |
| KDPOS | NUMC(6) | Y | | n_sales_order_item | sales order item |
| FIKRS | CHAR(4) | Y | | n_fm_area_sk | financial management area |
| GEBER | CHAR(3) | Y | | n_fund_sk | fund |
| FISTL | CHAR(16) | Y | | n_funds_center_sk | funds center |
| FIPEX | CHAR(14) | Y | | n_commit_item_sk | commitment item (funded program) |
| GRANT_NBR | CHAR(20) | Y | | n_grant_sk | grant |
| FUNC_AREA | CHAR(16) | Y | | n_func_area_sk | functional area |
| BUPLA | CHAR(4) | Y | | unmapped | business place |
| SECCO | CHAR(6) | Y | | unmapped | section code |
| TXJCD | CHAR(15) | Y | | n_tax_jurisdiction_sk | tax jurisdiction code |
| STCEG | CHAR(3) | Y | | unmapped | VAT registration number country |
| LAND1 | CHAR(3) | Y | | unmapped | country key |
| HBKID | CHAR(3) | Y | | unmapped | house bank ID |
| HKTID | CHAR(5) | Y | | unmapped | house bank account ID |
| BVORG | CHAR(10) | Y | | unmapped | trading partner business transaction |
| RFBEL | CHAR(10) | Y | | unmapped | reference document (clearing) |
| OBJNR | CHAR(22) | N | | n_object_sk | object number (CO object) |
| AWTYP | CHAR(5) | N | | n_ref_proc_sk | reference procedure |
| PSWSL | CHAR(10) | Y | | unmapped | key for currency translation of amounts |
| PSWBT | CURR(13,2) | Y | | unmapped | amount in object currency for cur. transl. |
| SAKNR | CHAR(10) | Y | | unmapped | G/L account (old) |
| ERLDN | CHAR(10) | Y | | unmapped | supplement for document number |
| XHERK | CHAR(2) | Y | | unmapped | origin of transaction in FI |
| FDTAG | DATS(8) | Y | | unmapped | day of entry in FI |
| COEP-like DERIVE | CHAR(1) | Y | | unmapped | derivation indicator |
| MATNR_L | CHAR(40) | Y | | unmapped | long material number |
| WERKS_L | CHAR(4) | Y | | unmapped | plant (long) |
| MENGE_L | QUAN(13,3) | Y | | unmapped | quantity (long) |
| LIFNR_L | CHAR(10) | Y | | unmapped | vendor (long) |
| KUNNR_L | CHAR(10) | Y | | unmapped | customer (long) |
| HKONT_L | CHAR(10) | Y | | unmapped | G/L account (long) |
| KOSTL_L | CHAR(10) | Y | | unmapped | cost center (long) |
| PRCTR_L | CHAR(10) | Y | | unmapped | profit center (long) |
| AUFNR_L | CHAR(12) | Y | | unmapped | order (long) |
| FISC_YEAR | NUMC(4) | Y | | n_fisc_year | fiscal year (derived) |
| XREF1_L | CHAR(12) | Y | | unmapped | reference key 1 (long) |
| XREF2_L | CHAR(12) | Y | | unmapped | reference key 2 (long) |
| XREF3_L | CHAR(20) | Y | | unmapped | reference key 3 (long) |
| BUDAT_2 | DATS(8) | Y | | unmapped | alt posting date field |

### BKPF
- grain: one row per accounting document header
- fsdm_anchor: fct_journal (header attributes; joined via DOCNR)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BUKRS | CHAR(4) | N | PK | n_company_code_sk | company code |
| BELNR | CHAR(10) | N | PK | n_doc_no | accounting document number |
| GJAHR | NUMC(4) | N | PK | n_fisc_year | fiscal year |
| MONAT | NUMC(2) | N | | n_fisc_period | posting period |
| BSTAT | CHAR(1) | N | | n_doc_status_sk | document status |
| STBLG | CHAR(10) | Y | | n_reversal_doc | reversal document number |
| STJAH | NUMC(4) | Y | | unmapped | reversal fiscal year |
| BLDAT | DATS(8) | N | | d_doc_date | document date |
| BUDAT | DATS(8) | N | | d_posting_date | posting date |
| XBLNR | CHAR(16) | Y | | n_ref_doc_no | reference document number |
| USNAM | CHAR(12) | Y | | n_user_sk | user who created |
| TCURR | CUKY C(5) | N | | n_doc_crcy_sk | transaction currency |
| TWAER | CUKY C(5) | Y | | n_ctr_crcy_sk | local currency of company code |
| KURSF | DEC(9,5) | Y | | unmapped | exchange rate |
| BKTXT | CHAR(25) | Y | | n_doc_header_text | document header text |
| XREF1 | CHAR(12) | Y | | unmapped | reference key 1 |
| XREF2 | CHAR(12) | Y | | unmapped | reference key 2 |
| XREF3 | CHAR(20) | Y | | unmapped | reference key 3 |
| BVORG | CHAR(10) | Y | | unmapped | trading partner business transaction |
| AWSYS | CHAR(10) | Y | | n_source_sys_sk | logical system |
| ARBGB | CHAR(30) | Y | | unmapped | business area of responsibility |
| GSBER | CHAR(4) | Y | | n_bus_area_sk | business area |
| DWERK | CHAR(4) | Y | | n_plant_sk | plant of receiving/issuing |
| XUSVR | CHAR(1) | Y | | unmapped | flag: admin user |
| AENAM | CHAR(12) | Y | | unmapped | name of last changer |
| AEDAT | DATS(8) | Y | | unmapped | date of last change |
| ERDAT | DATS(8) | Y | | ts_created | creation date |
| ERZET | TIMS(6) | Y | | unmapped | creation time |
| XSTOV | CHAR(1) | Y | | unmapped | reversal flag |
| STGRD | CHAR(1) | Y | | unmapped | reason for reversal |
| AUGBL | CHAR(10) | Y | | n_clearing_doc | clearing document |
| AUGDT | DATS(8) | Y | | d_clearing_date | clearing date |
| XMWST | CHAR(1) | Y | | unmapped | flag: tax calculated automatically |
| TXJCD | CHAR(15) | Y | | n_tax_jurisdiction_sk | tax jurisdiction |
| POOPER | NUMC(2) | Y | | unmapped | posting period (special) |
| FIKRS | CHAR(4) | Y | | n_fm_area_sk | FM area |
| XBLNR1 | CHAR(16) | Y | | unmapped | ref doc (long) |
| XBLNR2 | CHAR(16) | Y | | unmapped | ref doc (long) |
| BVTYP | CHAR(4) | Y | | unmapped | business transaction type |
| RLDNR | CHAR(2) | Y | | n_ledger_sk | ledger |
| RRCTY | CHAR(1) | Y | | unmapped | reconciliation account type |

### BSEG
- grain: one row per legacy FI line item (classic GL view; superseded by ACDOCA lines)
- fsdm_anchor: fct_journal (legacy fallback source)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BUKRS | CHAR(4) | N | PK | n_company_code_sk | company code |
| BELNR | CHAR(10) | N | PK | n_doc_no | document number |
| GJAHR | NUMC(4) | N | PK | n_fisc_year | fiscal year |
| BUZEI | NUMC(3) | N | PK | n_doc_line | line item number |
| SHKZG | CHAR(1) | N | | n_dr_cr_flag | debit/credit indicator |
| HKONT | CHAR(10) | N | FK(SKA1) | n_gl_account_sk | G/L account |
| KOSTL | CHAR(10) | Y | | n_cost_center_sk | cost center |
| PRCTR | CHAR(10) | Y | | n_profit_center_sk | profit center |
| SEGMENT | CHAR(10) | Y | | n_segment_sk | segment |
| AUFNR | CHAR(12) | Y | | n_order_sk | order |
| PROJK | CHAR(24) | Y | | n_project_sk | project |
| PSPNR | NUMC(8) | Y | | n_wbs_internal_sk | WBS element |
| LIFNR | CHAR(10) | Y | FK(LFA1) | n_vendor_sk | vendor |
| KUNNR | CHAR(10) | Y | FK(KNA1) | n_customer_sk | customer |
| MATNR | CHAR(18) | Y | | n_material_sk | material |
| WERKS | CHAR(4) | Y | | n_plant_sk | plant |
| GSBER | CHAR(4) | Y | | n_bus_area_sk | business area |
| MWSKZ | CHAR(2) | Y | | n_tax_code_sk | tax code |
| WRBTR | CURR(13,2) | N | | n_amount_doc_ccy | amount in document currency |
| DMBTR | CURR(13,2) | N | | n_amount_func_ccy | amount in local currency |
| DMBE2 | CURR(13,2) | Y | | n_amount_glob_ccy_2 | 2nd local currency |
| DMBE3 | CURR(13,2) | Y | | n_amount_glob_ccy_3 | 3rd local currency |
| WMWST | CURR(13,2) | Y | | n_tax_amount_doc_ccy | tax amount |
| MWSTS | CURR(13,2) | Y | | unmapped | tax amount local |
| MENGE | QUAN(13,3) | Y | | n_quantity | quantity |
| MEINS | UNIT C(3) | Y | | n_uom_sk | base unit |
| ZUONR | CHAR(18) | Y | | n_assignment | assignment number |
| XREF1 | CHAR(12) | Y | | unmapped | reference key 1 |
| XREF2 | CHAR(12) | Y | | unmapped | reference key 2 |
| XREF3 | CHAR(20) | Y | | unmapped | reference key 3 |
| REBZG | CHAR(10) | Y | | n_invoice_doc | invoice document number |
| REBZJ | NUMC(4) | Y | | unmapped | invoice fiscal year |
| REBZT | CHAR(1) | Y | | unmapped | invoice line item type |
| ANLN1 | CHAR(12) | Y | FK(ANLA) | n_asset_sk | main asset number |
| ANLN2 | CHAR(4) | Y | | n_sub_asset_sk | sub-number |
| ANLN3 | CHAR(6) | Y | | unmapped | asset line item |
| ANBWA | CHAR(3) | Y | | unmapped | asset transaction type |
| AUGDT | DATS(8) | Y | | d_clearing_date | clearing date |
| AUGBL | CHAR(10) | Y | | n_clearing_doc | clearing document |
| KOART | CHAR(1) | Y | | unmapped | account type (D/K/S/M) |
| UMWSK | CHAR(2) | Y | | unmapped | special tax code |
| HBKID | CHAR(3) | Y | | unmapped | house bank |
| HKTID | CHAR(5) | Y | | unmapped | house bank account |
| BZDAT | DATS(8) | Y | | unmapped | baseline date for cash discount |
| SKNTO | CURR(13,2) | Y | | unmapped | cash discount amount |
| WSKTO | CURR(13,2) | Y | | unmapped | cash discount in doc crcy |
| BELNR_G | CHAR(10) | Y | | unmapped | document number of payment |
| XBLNR | CHAR(16) | Y | | n_ref_doc_no | reference document |
| TOCTY | CHAR(1) | Y | | unmapped | transaction type |
| SPGL | CHAR(1) | Y | | unmapped | special G/L indicator |
| FDTAG | DATS(8) | Y | | unmapped | FI document day |
| VBUND | CHAR(12) | Y | | unmapped | company code of trading partner |

### GLPCT
- grain: one row per company code / G/L account / fiscal period total (PCT = totals table for classic GL)
- fsdm_anchor: fct_gl_balance
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BUKRS | CHAR(4) | N | PK | n_company_code_sk | company code |
| BELNR | CHAR(10) | Y | | n_doc_no | (totals rows: blank/doc ref) |
| GJAHR | NUMC(4) | N | PK | n_fisc_year | fiscal year |
| MONAT | NUMC(2) | N | PK | n_fisc_period | period |
| KTOPL | CHAR(2) | N | | n_coa_sk | chart of accounts |
| HKONT | CHAR(10) | N | PK | n_gl_account_sk | G/L account |
| RTCUR | CUKY C(5) | N | | n_crcy_sk | currency key (10=co code crcy, 30=obj crcy) |
| UMSON | CHAR(1) | Y | | unmapped | special period flag |
| SLALF | CURR(15,2) | Y | | n_open_debit | opening balance debit |
| SLALH | CURR(15,2) | Y | | n_open_credit | opening balance credit |
| SALF0 | CURR(15,2) | Y | | n_open_balance | opening balance (signed) |
| TSALF | CURR(15,2) | Y | | n_turn_debit | total debit postings |
| TSALH | CURR(15,2) | Y | | n_turn_credit | total credit postings |
| SALF1 | CURR(15,2) | Y | | n_close_balance | closing balance (signed) |
| MSLSL | QUAN(13,3) | Y | | n_qty_turn | quantity total |
| OPSAL | CURR(15,2) | Y | | n_open_balance_alt | opening balance (alt) |
| DMBTR0 | CURR(15,2) | Y | | unmapped | amounts in co code crcy |
| DMBTR1 | CURR(15,2) | Y | | unmapped | |
| DMBTR2 | CURR(15,2) | Y | | unmapped | |
| DMBTR3 | CURR(15,2) | Y | | unmapped | |
| WMWST0 | CURR(15,2) | Y | | unmapped | tax amounts |
| WMWST1 | CURR(15,2) | Y | | unmapped | |
| SOLSL | QUAN(13,3) | Y | | unmapped | quantity opening |
| KOSTL | CHAR(10) | Y | | n_cost_center_sk | (for cost element totals rows) |
| PRCTR | CHAR(10) | Y | | n_profit_center_sk | |
| SEGMENT | CHAR(10) | Y | | n_segment_sk | |
| PASUB | CHAR(10) | Y | | unmapped | partner segment |
| FIPEX | CHAR(14) | Y | | unmapped | commitment item |
| GEBER | CHAR(3) | Y | | unmapped | fund |
| GRANT_NBR | CHAR(20) | Y | | unmapped | grant |
| MEASURE | UNIT C(3) | Y | | unmapped | quantity unit |
| FISC_YEAR | NUMC(4) | Y | | n_fisc_year | fiscal year alt |
| PERIV | CHAR(2) | Y | | unmapped | fiscal year variant |

### FAGLFLEXT
- grain: one row per ledger / company code / G/L account / fiscal period — New G/L period totals (replaces GLPCT in S/4HANA)
- fsdm_anchor: fct_gl_balance
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| RCLNT | MANDT C(3) | N | PK | n_tenant_sk | client |
| RLDNR | CHAR(2) | N | PK | n_ledger_sk | ledger |
| RYEAR | NUMC(4) | N | PK | n_fisc_year | fiscal year |
| RPER | NUMC(2) | N | PK | n_fisc_period | period |
| RCOMP | CHAR(6) | N | PK | n_company_code_sk | company code |
| RACCT | CHAR(10) | N | PK | n_gl_account_sk | G/L account |
| RCNCR | CUKY C(5) | N | | n_crcy_sk | currency (10/20/30) |
| RTYP | CHAR(1) | N | | unmapped | record type |
| RFAREA | CHAR(4) | Y | | unmapped | functional area |
| SEGMENT | CHAR(10) | Y | | n_segment_sk | segment |
| RASSC | CHAR(10) | Y | | unmapped | partner company |
| PRCTR | CHAR(10) | Y | | n_profit_center_sk | profit center |
| KOSTL | CHAR(10) | Y | | n_cost_center_sk | cost center (cost element rows) |
| HKONT_SRC | CHAR(10) | Y | | unmapped | source account |
| AMOUNT_OP_DEB | CURR(15,2) | Y | | n_open_debit | opening debit |
| AMOUNT_OP_CRE | CURR(15,2) | Y | | n_open_credit | opening credit |
| AMOUNT_OP_BAL | CURR(15,2) | Y | | n_open_balance | opening balance signed |
| AMOUNT_PD_DEB | CURR(15,2) | Y | | n_turn_debit | period debit |
| AMOUNT_PD_CRE | CURR(15,2) | Y | | n_turn_credit | period credit |
| AMOUNT_PD_BAL | CURR(15,2) | Y | | n_turn_balance | period balance signed |
| AMOUNT_CL_DEB | CURR(15,2) | Y | | n_close_debit | closing debit |
| AMOUNT_CL_CRE | CURR(15,2) | Y | | n_close_credit | closing credit |
| AMOUNT_CL_BAL | CURR(15,2) | Y | | n_close_balance | closing balance signed |
| QTY_OP | QUAN(13,3) | Y | | n_qty_open | opening quantity |
| QTY_PD | QUAN(13,3) | Y | | n_qty_turn | period quantity |
| QTY_CL | QUAN(13,3) | Y | | n_qty_close | closing quantity |
| TAX_AMOUNT_PD | CURR(15,2) | Y | | n_tax_amount | tax amount period |
| PSWBT | CURR(15,2) | Y | | unmapped | amount in object currency |
| PSWSL | CHAR(10) | Y | | unmapped | object currency key |
| BUDAT | DATS(8) | Y | | unmapped | last posting date |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |
| XBKNZ | CHAR(1) | Y | | unmapped | balance carryforward flag |
| XSPGL | CHAR(1) | Y | | unmapped | special G/L flag |
| FISC_YEAR_PER | CHAR(7) | Y | | unmapped | fiscal year-period (YYYYPPP) |

### SKA1
- grain: one row per chart of accounts / G/L account (account master, operative CoA)
- fsdm_anchor: dim_product (G/L account dimension feed)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| KTOPL | CHAR(2) | N | PK | n_coa_sk | chart of accounts |
| SAKNR | CHAR(10) | N | PK | n_gl_account_sk | G/L account number |
| KTEXT | CHAR(20) | Y | | n_gl_account_name | short text |
| LTEXT | CHAR(40) | Y | | n_gl_account_desc | long text |
| GLACC | CHAR(10) | Y | | unmapped | alternative account number |
| XBILK | CHAR(1) | Y | | n_bs_flag | balance sheet account flag |
| XPLFA | CHAR(1) | Y | | unmapped | P&L account flag |
| BILANZ | CHAR(1) | Y | | unmapped | account group for balance sheet |
| GVTYP | CHAR(1) | Y | | unmapped | P&L statement version |
| KTOXS | CHAR(2) | Y | | unmapped | account group (chart) |
| SPRAS | CHAR(1) | Y | | unmapped | language key |
| ERDAT | DATS(8) | Y | | ts_created | creation date |
| ERNAM | CHAR(12) | Y | | unmapped | created by |
| XLOEV | CHAR(1) | Y | | unmapped | deletion flag |
| XAVWN | CHAR(1) | Y | | unmapped | flag: account for automatic clearing |
| XSALH | CHAR(1) | Y | | unmapped | flag: account allowed as balance |
| XKNTL | CHAR(1) | Y | | unmapped | flag: line item display |
| XMITK | CHAR(1) | Y | | unmapped | flag: open item management |
| XOPLK | CHAR(1) | Y | | unmapped | flag: open item management clearing |
| MWSKZ | CHAR(2) | Y | | n_tax_code_sk | default tax code |
| BEGRU | CHAR(4) | Y | | unmapped | authorization group |

### SKB1
- grain: one row per company code / G/L account (company-code-specific account master)
- fsdm_anchor: fsdm_d_control (posting control) / dim_product
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BUKRS | CHAR(4) | N | PK | n_company_code_sk | company code |
| SAKNR | CHAR(10) | N | PK | n_gl_account_sk | G/L account |
| KTEXT | CHAR(20) | Y | | n_gl_account_name | short text (co code) |
| LTEXT | CHAR(40) | Y | | unmapped | long text |
| BILKZ | CHAR(1) | Y | | n_bs_flag | BS/PL indicator |
| XOPBD | CHAR(1) | Y | | unmapped | flag: open item management |
| XSLVZ | CHAR(1) | Y | | unmapped | flag: line item display |
| XKONT | CHAR(1) | Y | | unmapped | flag: account is reconciliation |
| XMITK | CHAR(1) | Y | | unmapped | flag: open item mgmt required |
| XSHB1 | CHAR(1) | Y | | unmapped | flag: tax only posting allowed |
| XSHB2 | CHAR(1) | Y | | unmapped | flag: tax amount update |
| XSHB3 | CHAR(1) | Y | | unmapped | flag: no tax |
| XSCHM | CHAR(1) | Y | | unmapped | flag: schema group |
| XLOEV | CHAR(1) | Y | | unmapped | deletion flag |
| XAUSZ | CHAR(1) | Y | | unmapped | flag: clearing without tax |
| MWSKZ | CHAR(2) | Y | | n_tax_code_sk | sales tax code |
| HBKID | CHAR(3) | Y | | unmapped | house bank |
| HKTID | CHAR(5) | Y | | unmapped | house bank account |
| FDGRP | CHAR(4) | Y | | unmapped | group for financial statement version |
| BEGRU | CHAR(4) | Y | | unmapped | authorization group |
| KTOPL | CHAR(2) | Y | | n_coa_sk | chart of accounts |
| ERDAT | DATS(8) | Y | | ts_created | creation date |
| ERNAM | CHAR(12) | Y | | unmapped | created by |
| ZUAWA | CHAR(3) | Y | | unmapped | sorting key for line items |
| XINTB | CHAR(1) | Y | | unmapped | flag: account for internal postings |
| XNKOR | CHAR(1) | Y | | unmapped | flag: not a reconciliation account |
| SAKUR | CHAR(10) | Y | | unmapped | G/L account for cash discount |
| XKRES | CHAR(1) | Y | | unmapped | flag: account for accruals |
| XEGLD | CHAR(1) | Y | | unmapped | flag: extended G/L posting |
| XLGORT | CHAR(1) | Y | | unmapped | flag: storage location required |
| XWIAU | CHAR(1) | Y | | unmapped | flag: document splitting |

### T001
- grain: one row per company code (company code master)
- fsdm_anchor: dim_org_unit
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BUKRS | CHAR(4) | N | PK | n_company_code_sk | company code |
| BUTXT | CHAR(25) | Y | | n_org_name | company name |
| LAND1 | CHAR(3) | Y | | n_country_sk | country key |
| WAERS | CUKY C(5) | Y | | n_func_crcy_sk | local currency |
| SPRAS | CHAR(1) | Y | | unmapped | language |
| AKONT | CHAR(10) | Y | | unmapped | reconciliation account AP |
| XVERM | CHAR(1) | Y | | unmapped | flag: dunning per company code |
| TOGRU | CHAR(4) | Y | | unmapped | tolerance group |
| HBKID | CHAR(3) | Y | | unmapped | house bank |
| XAZON | CHAR(1) | Y | | unmapped | flag: interest on arrears per co code |
| ZINRT | DEC(2,0) | Y | | unmapped | interest rate |
| ZINDT | DATS(8) | Y | | unmapped | interest from date |
| KURST | CHAR(5) | Y | | unmapped | exchange rate type |
| RELID | CHAR(2) | Y | | unmapped | release level |
| FCONT | CHAR(2) | Y | | unmapped | fiscal year variant check |
| ADDBP | CHAR(6) | Y | | unmapped | street/house number |
| ADRNR | CHAR(10) | Y | | n_address_sk | address number |
| STCEG | CHAR(18) | Y | | unmapped | VAT registration number |
| TXJCD | CHAR(15) | Y | | n_tax_jurisdiction_sk | tax jurisdiction |
| XEDIP | CHAR(1) | Y | | unmapped | flag: EDI with vendors |
| SPERR | CHAR(1) | Y | | unmapped | posting period lock |
| XLOEV | CHAR(1) | Y | | unmapped | deletion flag |
| ERDAT | DATS(8) | Y | | ts_created | creation date |
| ERNAM | CHAR(12) | Y | | unmapped | created by |
| PSKTO | CHAR(10) | Y | | unmapped | cash discount clearing account |
| MGRUP | CHAR(3) | Y | | unmapped | account group for vendors |
| XPPIE | CHAR(1) | Y | | unmapped | flag: posting without tax |
| XSKAT | CHAR(1) | Y | | unmapped | flag: tax account determination |
| WEBTR | CURR(13,2) | Y | | unmapped | GR/IR clearing tolerance |
| XVALS | CHAR(1) | Y | | unmapped | flag: valuation differences clearing |
| SSBGR | CHAR(3) | Y | | unmapped | group for automatic clearing |
| XUSTA | CHAR(1) | Y | | unmapped | flag: tax return per company code |
| INTVERS | CHAR(1) | Y | | unmapped | version of interest calculation |

### T001K
- grain: one row per valuation area (plant/valuation grouping) — company code + valuation level
- fsdm_anchor: dim_org_unit
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BUKRS | CHAR(4) | N | PK | n_company_code_sk | company code |
| BWKEY | CHAR(4) | N | PK | n_valuation_area_sk | valuation area (plant) |
| BEZNE | CHAR(30) | Y | | n_org_name | name of valuation area |
| WAERS | CUKY C(5) | Y | | n_func_crcy_sk | currency |
| KKREF | CHAR(4) | Y | | unmapped | cross-company code clearing ref |
| XBWTA | CHAR(1) | Y | | unmapped | flag: valuation at plant level |
| XBWBK | CHAR(1) | Y | | unmapped | flag: valuation at co code level |
| SPERR | CHAR(1) | Y | | unmapped | posting lock |
| XLOEV | CHAR(1) | Y | | unmapped | deletion flag |
| ERDAT | DATS(8) | Y | | ts_created | creation date |
| ERNAM | CHAR(12) | Y | | unmapped | created by |
| KKPRO | CHAR(4) | Y | | unmapped | company code for cross-co clearing |
| XEXBW | CHAR(1) | Y | | unmapped | flag: extended valuation |
| BUKRS_K | CHAR(4) | Y | | unmapped | co code of valuation area |
| BWKEY_L | CHAR(4) | Y | | unmapped | long valuation area |
| KKREF_L | CHAR(4) | Y | | unmapped | long cross-co ref |
| BEZNE_L | CHAR(30) | Y | | unmapped | long name |
| XBWTA_L | CHAR(1) | Y | | unmapped | long flag plant valuation |
| XBWBK_L | CHAR(1) | Y | | unmapped | long flag co valuation |
| KKPRO_L | CHAR(4) | Y | | unmapped | long co code cross clearing |

### T003
- grain: one row per document type (FI document type master)
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BLART | CHAR(2) | N | PK | n_doc_type_sk | document type |
| BTXT | CHAR(25) | Y | | n_doc_type_name | document type text |
| XNEGP | CHAR(1) | Y | | unmapped | flag: negative postings allowed |
| XSPER | CHAR(1) | Y | | unmapped | flag: account type not allowed |
| XREBP | CHAR(1) | Y | | unmapped | flag: reversal via negative posting |
| AUGBL | CHAR(1) | Y | | unmapped | clearing allowed |
| XAUFT | CHAR(1) | Y | | unmapped | flag: document type for clearing |
| XRUEC | CHAR(1) | Y | | unmapped | flag: reversal doc required |
| XVORL | CHAR(1) | Y | | unmapped | flag: transaction for reversal |
| KTOPL | CHAR(2) | Y | | n_coa_sk | chart of accounts |
| LTEXT | CHAR(40) | Y | | unmapped | long text |
| SPRAS | CHAR(1) | Y | | unmapped | language |
| XBLGM | CHAR(1) | Y | | unmapped | flag: document type for parked docs |
| NUMKI | CHAR(2) | Y | | unmapped | number range interval |
| XKOMP | CHAR(1) | Y | | unmapped | flag: compensation posting |
| XRGUM | CHAR(1) | Y | | unmapped | flag: reversal of parked doc |
| XEGLD | CHAR(1) | Y | | unmapped | flag: extended G/L |
| BLART_L | CHAR(2) | Y | | unmapped | long document type |
| BTXT_L | CHAR(25) | Y | | unmapped | long text |
| XAVIS | CHAR(1) | Y | | unmapped | flag: document type for clearing w/ advice |
| XJEIN | CHAR(1) | Y | | unmapped | flag: journal entry (FI) |
| STKZT | CHAR(1) | Y | | unmapped | flag: statistical posting |
| XSKAT | CHAR(1) | Y | | unmapped | flag: tax adjustment posting |
| XBLNT | CHAR(1) | Y | | unmapped | flag: noted items |
| UMKZ | CHAR(1) | Y | | unmapped | turnover indicator |
| SHBKZ | CHAR(1) | Y | | unmapped | debit/credit posting flag |
| XEGLD_L | CHAR(1) | Y | | unmapped | long flag extended G/L |
| BSTAT | CHAR(1) | Y | | unmapped | document status default |
| XAUFA | CHAR(1) | Y | | unmapped | flag: clearing doc for payment advice |
| AUFAK | CHAR(1) | Y | | unmapped | flag: clearing without posting |
| XUMAR | CHAR(1) | Y | | unmapped | flag: document for reversal only |
| XUMSK | CHAR(1) | Y | | unmapped | flag: special clearing indicator |

## Module: FI-AP (Accounts Payable)
### LFA1
- grain: one row per vendor (general section, client level)
- fsdm_anchor: dim_org_unit (vendor dimension feed)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| LIFNR | CHAR(10) | N | PK | n_vendor_sk | vendor account number |
| NAME1 | CHAR(35) | Y | | n_vendor_name | vendor name |
| NAME2 | CHAR(35) | Y | | unmapped | name 2 |
| NAME3 | CHAR(35) | Y | | unmapped | name 3 |
| NAME4 | CHAR(35) | Y | | unmapped | name 4 |
| SORTL | CHAR(10) | Y | | unmapped | sort field |
| STCD1 | CHAR(16) | Y | | unmapped | tax number 1 |
| STCD2 | CHAR(11) | Y | | unmapped | tax number 2 |
| STCD3 | CHAR(18) | Y | | unmapped | tax number 3 |
| STCD4 | CHAR(18) | Y | | unmapped | tax number 4 |
| STCD5 | CHAR(60) | Y | | unmapped | tax number 5 |
| STCEG | CHAR(18) | Y | | unmapped | VAT registration number |
| ANRED | CHAR(15) | Y | | unmapped | title |
| KONZS | CHAR(10) | Y | | unmapped | search term |
| VBUND | CHAR(12) | Y | | unmapped | trading partner co code |
| BAHNS | CHAR(15) | Y | | unmapped | railway |
| BANKS | CHAR(3) | Y | | unmapped | bank country key |
| BANKL | CHAR(15) | Y | | unmapped | bank key |
| BANKN | CHAR(18) | Y | | unmapped | bank account number |
| KOCHK | CHAR(2) | Y | | unmapped | check digit bank account |
| PSTLZ | CHAR(10) | Y | | unmapped | postal code |
| ORT01 | CHAR(35) | Y | | n_city | city |
| ORT02 | CHAR(35) | Y | | unmapped | city 2 |
| PFACH | CHAR(10) | Y | | unmapped | PO box |
| PSTL2 | CHAR(10) | Y | | unmapped | PO box postal code |
| LAND1 | CHAR(3) | Y | | n_country_sk | country key |
| REGIO | CHAR(3) | Y | | n_region_sk | region |
| STRAS | CHAR(60) | Y | | n_street | street/house number |
| ADRNR | CHAR(10) | Y | | n_address_sk | address number |
| MCOD1 | CHAR(25) | Y | | unmapped | search term 1 |
| MCOD3 | CHAR(25) | Y | | unmapped | search term 3 |
| SPRAS | CHAR(1) | Y | | unmapped | language key |
| TELF1 | CHAR(16) | Y | | unmapped | telephone 1 |
| TELF2 | CHAR(16) | Y | | unmapped | telephone 2 |
| TELFX | CHAR(30) | Y | | unmapped | fax |
| TELTX | CHAR(30) | Y | | unmapped | teletex |
| TELX1 | CHAR(30) | Y | | unmapped | telex |
| DATLT | DATS(8) | Y | | unmapped | data exchange date |
| KONTO | CHAR(10) | Y | | unmapped | short key for account |
| KUNNR | CHAR(10) | Y | | unmapped | customer number at vendor |
| BAHNE | CHAR(15) | Y | | unmapped | express train station |
| LFABC | CHAR(1) | Y | | unmapped | ABC indicator |
| WEBTR | CURR(15,2) | Y | | unmapped | GR/IR tolerance |
| XAUSZ | CHAR(1) | Y | | unmapped | flag: clearing without tax |
| XEDIP | CHAR(1) | Y | | unmapped | flag: EDI processing |
| XLOEV | CHAR(1) | Y | | unmapped | deletion flag |
| XZEMP | CHAR(1) | Y | | unmapped | flag: payment notice |
| SPERR | CHAR(1) | Y | | unmapped | payment block |
| LNRZA | CHAR(8) | Y | | unmapped | alternative payee |
| ZWELS | CHAR(15) | Y | | unmapped | payment methods |
| XVERM | CHAR(1) | Y | | unmapped | dunning flag |
| KULTG | CHAR(2) | Y | | unmapped | dunning procedure |
| MAHN1 | CHAR(1) | Y | | unmapped | dunning level 1 |
| MAHN2 | CHAR(1) | Y | | unmapped | dunning level 2 |
| MAHN3 | CHAR(1) | Y | | unmapped | dunning level 3 |
| ZINDT | DATS(8) | Y | | unmapped | dunning from date |
| DATLZ | DATS(8) | Y | | unmapped | last dunning date |
| XDEZV | CHAR(1) | Y | | unmapped | flag: individual dunning |
| ZUAWA | CHAR(3) | Y | | unmapped | sorting key for payment |
| FDGRP | CHAR(4) | Y | | unmapped | financial statement version group |
| BUSAB | CHAR(2) | Y | | unmapped | accounting clerk |
| AKONT | CHAR(10) | Y | | unmapped | reconciliation account |
| LNBRK | CHAR(2) | Y | | unmapped | head office account |
| ZTERM | CHAR(2) | Y | | unmapped | payment terms |
| REPRF | CHAR(30) | Y | | unmapped | internet/email |
| TOGRU | CHAR(4) | Y | | unmapped | tolerance group |
| HBKID | CHAR(3) | Y | | unmapped | house bank |
| XPORE | CHAR(1) | Y | | unmapped | flag: one-time account |
| X chic | CHAR(1) | Y | | unmapped | flag: central data |
| QSSYS | CHAR(4) | Y | | unmapped | QM system |
| KRAUS | CHAR(10) | Y | | unmapped | external manufacturer number |
| JMZAH | NUMC(4) | Y | | unmapped | annual payment count |
| JMDAT | DATS(8) | Y | | unmapped | annual payment date |
| EIKTO | CHAR(12) | Y | | unmapped | payee account |
| XVERB | CHAR(1) | Y | | unmapped | flag: payment advice by EDI |
| FITYP | CHAR(2) | Y | | unmapped | tax type |
| STGDL | CHAR(17) | Y | | unmapped | tax liability account |
| STKZN | CHAR(1) | Y | | unmapped | tax number indicator |
| XEZER | CHAR(1) | Y | | unmapped | flag: certificate receipt |
| DATL9 | DATS(8) | Y | | unmapped | last update date |
| NODEL | CHAR(1) | Y | | unmapped | flag: no deletion |
| JMABS | CHAR(1) | Y | | unmapped | payment count indicator |
| VSBED | CHAR(2) | Y | | unmapped | shipping conditions |
| INCO1 | CHAR(3) | Y | | unmapped | incoterms 1 |
| INCO2 | CHAR(28) | Y | | unmapped | incoterms 2 |
| INCO3_L | CHAR(70) | Y | | unmapped | incoterms location long |
| LFURL | CHAR(255) | Y | | unmapped | vendor URL |
| J_1KFREPRE | CHAR(40) | Y | | unmapped | representative name |
| J_1KFTBUS | CHAR(40) | Y | | unmapped | business type |
| J_1KFTIND | CHAR(40) | Y | | unmapped | industry |
| CRIT | CHAR(2) | Y | | unmapped | scoring criterion |
| SBGRP | CHAR(4) | Y | | unmapped | subgroup |
| XSKLF | CHAR(1) | Y | | unmapped | flag: withholding tax exemption |
| DTAWS | CHAR(2) | Y | | unmapped | withholding tax type |
| WITHT | CHAR(2) | Y | | unmapped | withholding tax code |
| QSREC | CHAR(2) | Y | | unmapped | receipt type |
| QSSKZ | CHAR(1) | Y | | unmapped | withholding tax indicator |
| QLAND | CHAR(3) | Y | | unmapped | withholding tax country |
| BLNKZ | CHAR(1) | Y | | unmapped | blank key |
| MINDK | CHAR(1) | Y | | unmapped | reminder block |
| PSOCK | CHAR(2) | Y | | unmapped | lock for payment transactions |
| GRICU | CHAR(1) | Y | | unmapped | GR/IR clearing per co code |
| GRIDT | DATS(8) | Y | | unmapped | GR/IR clearing date |
| XEIGN | CHAR(1) | Y | | unmapped | flag: own payment |
| XAUSL | CHAR(1) | Y | | unmapped | flag: clearing with special G/L |
| XZNER | CHAR(1) | Y | | unmapped | flag: payment notice to payee |
| TLFXN | CHAR(30) | Y | | unmapped | fax number long |
| STCDT | CHAR(2) | Y | | unmapped | tax number type |
| STCD6 | CHAR(60) | Y | | unmapped | tax number 6 |
| XKCUST | CHAR(1) | Y | | unmapped | flag: customer also vendor |

### LFB1
- grain: one row per vendor / company code (company-code section)
- fsdm_anchor: dim_org_unit (vendor-company attributes) / fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BUKRS | CHAR(4) | N | PK | n_company_code_sk | company code |
| LIFNR | CHAR(10) | N | PK | n_vendor_sk | vendor |
| AKONT | CHAR(10) | Y | | n_recon_account_sk | reconciliation account AP |
| XVERM | CHAR(1) | Y | | unmapped | dunning flag |
| ZUAWA | CHAR(3) | Y | | unmapped | payment sorting key |
| FDGRP | CHAR(4) | Y | | unmapped | financial statement version group |
| BUSAB | CHAR(2) | Y | | unmapped | accounting clerk |
| AKONT_L | CHAR(10) | Y | | unmapped | long recon account |
| XLOEV | CHAR(1) | Y | | unmapped | deletion flag |
| ZTERM | CHAR(2) | Y | | unmapped | payment terms |
| REPRF | CHAR(30) | Y | | unmapped | email |
| TOGRU | CHAR(4) | Y | | unmapped | tolerance group |
| HBKID | CHAR(3) | Y | | unmapped | house bank |
| XPORE | CHAR(1) | Y | | unmapped | one-time account flag |
| ZWELS | CHAR(15) | Y | | unmapped | payment methods |
| LNRZE | CHAR(10) | Y | | unmapped | alternative payee in co code |
| WEBTR | CURR(13,2) | Y | | unmapped | GR/IR clearing amount |
| XDEZV | CHAR(1) | Y | | unmapped | individual dunning flag |
| KULTG | CHAR(2) | Y | | unmapped | dunning procedure |
| MAHN1 | CHAR(1) | Y | | unmapped | dunning level 1 |
| MAHN2 | CHAR(1) | Y | | unmapped | dunning level 2 |
| MAHN3 | CHAR(1) | Y | | unmapped | dunning level 3 |
| ZINDT | DATS(8) | Y | | unmapped | dunning from date |
| DATLZ | DATS(8) | Y | | unmapped | last dunning run date |
| XAUSZ | CHAR(1) | Y | | unmapped | clearing without tax flag |
| SPERR | CHAR(1) | Y | | unmapped | payment block |
| XEDIP | CHAR(1) | Y | | unmapped | EDI flag |
| XZEMP | CHAR(1) | Y | | unmapped | payment notice flag |
| PSKTO | CHAR(10) | Y | | unmapped | cash discount clearing account |
| QSSYS | CHAR(4) | Y | | unmapped | QM system |
| XVERB | CHAR(1) | Y | | unmapped | payment advice by EDI |
| MGRUP | CHAR(3) | Y | | unmapped | vendor account group |

### LFBK
- grain: one row per vendor / bank country / bank key (vendor bank details)
- fsdm_anchor: fsi_d_contract (payment/bank attributes feed)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| LIFNR | CHAR(10) | N | PK | n_vendor_sk | vendor |
| BANKS | CHAR(3) | N | PK | n_bank_country_sk | bank country |
| BANKL | CHAR(15) | N | PK | n_bank_key_sk | bank key |
| BANKN | CHAR(18) | Y | | n_bank_account | bank account number |
| KOCHK | CHAR(2) | Y | | unmapped | check digit |
| BKREF | CHAR(30) | Y | | unmapped | bank reference |
| XEZER | CHAR(1) | Y | | unmapped | flag: certificate for bank details |
| DATLZ | DATS(8) | Y | | unmapped | valid-from date |
| DATBI | DATS(8) | Y | | unmapped | valid-to date |
| BKTTX | CHAR(30) | Y | | unmapped | bank name supplement |
| XLOEV | CHAR(1) | Y | | unmapped | deletion flag |
| ERDAT | DATS(8) | Y | | ts_created | creation date |
| ERNAM | CHAR(12) | Y | | unmapped | created by |
| ZINDT | DATS(8) | Y | | unmapped | change date |
| ZAVNE | CHAR(10) | Y | | unmapped | changed by |
| XBANK | CHAR(1) | Y | | unmapped | flag: bank details maintained |
| XKOEX | CHAR(1) | Y | | unmapped | flag: account number check |
| IBAN | CHAR(34) | Y | | n_iban | IBAN |
| SWIFT | CHAR(11) | Y | | unmapped | SWIFT/BIC |
| BANKN_L | CHAR(18) | Y | | unmapped | long account number |
| PMPRI | CHAR(1) | Y | | unmapped | primary bank flag |

### BSIK
- grain: one row per open vendor line item (AP open items)
- fsdm_anchor: fct_journal (open AP items) / fsi_d_contract
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BUKRS | CHAR(4) | N | PK | n_company_code_sk | company code |
| LIFNR | CHAR(10) | N | PK | n_vendor_sk | vendor |
| BELNR | CHAR(10) | N | PK | n_doc_no | document number |
| GJAHR | NUMC(4) | N | PK | n_fisc_year | fiscal year |
| BUZEI | NUMC(3) | N | PK | n_doc_line | line item |
| SHKZG | CHAR(1) | N | | n_dr_cr_flag | debit/credit |
| HKONT | CHAR(10) | N | FK(SKB1) | n_gl_account_sk | G/L account |
| WRBTR | CURR(13,2) | N | | n_amount_doc_ccy | amount doc crcy |
| DMBTR | CURR(13,2) | N | | n_amount_func_ccy | amount local crcy |
| WMWST | CURR(13,2) | Y | | n_tax_amount_doc_ccy | tax amount |
| MWSTS | CURR(13,2) | Y | | unmapped | tax amount local |
| MWSKZ | CHAR(2) | Y | | n_tax_code_sk | tax code |
| ZFBDT | DATS(8) | Y | | d_baseline_date | baseline date for cash discount |
| ZBD1T | NUMC(3) | Y | | unmapped | cash discount days 1 |
| ZBD1P | DEC(5,2) | Y | | unmapped | cash discount % 1 |
| ZBD2T | NUMC(3) | Y | | unmapped | cash discount days 2 |
| ZBD2P | DEC(5,2) | Y | | unmapped | cash discount % 2 |
| ZBD3T | NUMC(3) | Y | | unmapped | net payment days |
| SKNTO | CURR(13,2) | Y | | unmapped | cash discount amount local |
| WSKTO | CURR(13,2) | Y | | unmapped | cash discount doc crcy |
| ZTERM | CHAR(2) | Y | | n_payment_terms_sk | payment terms |
| REBZG | CHAR(10) | Y | | n_invoice_doc | invoice doc number |
| REBZJ | NUMC(4) | Y | | unmapped | invoice year |
| XBLNR | CHAR(16) | Y | | n_ref_doc_no | reference document |
| ZUONR | CHAR(18) | Y | | n_assignment | assignment |
| GSBER | CHAR(4) | Y | | n_bus_area_sk | business area |
| KOSTL | CHAR(10) | Y | | n_cost_center_sk | cost center |
| UMSKS | CURR(13,2) | Y | | unmapped | special G/L amount local |
| UMSKZ | CHAR(2) | Y | | unmapped | special G/L tax code |
| HBKID | CHAR(3) | Y | | unmapped | house bank |
| HKTID | CHAR(5) | Y | | unmapped | house bank account |
| BLDAT | DATS(8) | N | | d_doc_date | document date |
| BUDAT | DATS(8) | N | | d_posting_date | posting date |
| WAERS | CUKY C(5) | N | | n_doc_crcy_sk | currency |
| XREF1 | CHAR(12) | Y | | unmapped | reference key 1 |
| XREF2 | CHAR(12) | Y | | unmapped | reference key 2 |
| XREF3 | CHAR(20) | Y | | unmapped | reference key 3 |
| BLART | CHAR(2) | N | | n_doc_type_sk | document type |
| BUCHG | CHAR(10) | Y | | unmapped | clearing doc (legacy) |
| AUGDT | DATS(8) | Y | | d_clearing_date | clearing date |
| AUGBL | CHAR(10) | Y | | n_clearing_doc | clearing document |
| ZLSPR | CHAR(1) | Y | | unmapped | payment block for payment program |
| HBKID2 | CHAR(3) | Y | | unmapped | house bank 2 |
| HKTID2 | CHAR(5) | Y | | unmapped | house bank account 2 |
| XNEGP | CHAR(1) | Y | | unmapped | negative posting flag |
| KZBEZ | CHAR(1) | Y | | unmapped | reference to payment transaction |
| PSWSL | CHAR(10) | Y | | unmapped | object currency key |
| PSWBT | CURR(13,2) | Y | | unmapped | object currency amount |

### BSAK
- grain: one row per cleared vendor line item (AP cleared items — audit trail)
- fsdm_anchor: fct_journal (cleared AP items)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BUKRS | CHAR(4) | N | PK | n_company_code_sk | company code |
| LIFNR | CHAR(10) | N | PK | n_vendor_sk | vendor |
| BELNR | CHAR(10) | N | PK | n_doc_no | document number |
| GJAHR | NUMC(4) | N | PK | n_fisc_year | fiscal year |
| BUZEI | NUMC(3) | N | PK | n_doc_line | line item |
| SHKZG | CHAR(1) | N | | n_dr_cr_flag | debit/credit |
| HKONT | CHAR(10) | N | | n_gl_account_sk | G/L account |
| WRBTR | CURR(13,2) | N | | n_amount_doc_ccy | amount doc crcy |
| DMBTR | CURR(13,2) | N | | n_amount_func_ccy | amount local |
| WMWST | CURR(13,2) | Y | | n_tax_amount_doc_ccy | tax |
| MWSKZ | CHAR(2) | Y | | n_tax_code_sk | tax code |
| ZFBDT | DATS(8) | Y | | d_baseline_date | baseline date |
| ZBD1T | NUMC(3) | Y | | unmapped | discount days 1 |
| ZBD1P | DEC(5,2) | Y | | unmapped | discount % 1 |
| ZBD2T | NUMC(3) | Y | | unmapped | discount days 2 |
| ZBD2P | DEC(5,2) | Y | | unmapped | discount % 2 |
| ZBD3T | NUMC(3) | Y | | unmapped | net days |
| SKNTO | CURR(13,2) | Y | | unmapped | discount amount local |
| WSKTO | CURR(13,2) | Y | | unmapped | discount amount doc crcy |
| ZTERM | CHAR(2) | Y | | n_payment_terms_sk | payment terms |
| REBZG | CHAR(10) | Y | | n_invoice_doc | invoice doc |
| XBLNR | CHAR(16) | Y | | n_ref_doc_no | reference document |
| ZUONR | CHAR(18) | Y | | n_assignment | assignment |
| GSBER | CHAR(4) | Y | | n_bus_area_sk | business area |
| KOSTL | CHAR(10) | Y | | n_cost_center_sk | cost center |
| BLDAT | DATS(8) | N | | d_doc_date | document date |
| BUDAT | DATS(8) | N | | d_posting_date | posting date |
| WAERS | CUKY C(5) | N | | n_doc_crcy_sk | currency |
| BLART | CHAR(2) | N | | n_doc_type_sk | document type |
| AUGBL | CHAR(10) | N | | n_clearing_doc | clearing document |
| AUGDT | DATS(8) | N | | d_clearing_date | clearing date |
| AUGGJ | NUMC(4) | Y | | unmapped | clearing year |
| XREF1 | CHAR(12) | Y | | unmapped | reference key 1 |
| XREF2 | CHAR(12) | Y | | unmapped | reference key 2 |
| XREF3 | CHAR(20) | Y | | unmapped | reference key 3 |
| HBKID | CHAR(3) | Y | | unmapped | house bank |
| HKTID | CHAR(5) | Y | | unmapped | house bank account |
| ZLSPR | CHAR(1) | Y | | unmapped | payment block |
| PSWSL | CHAR(10) | Y | | unmapped | object currency key |
| PSWBT | CURR(13,2) | Y | | unmapped | object currency amount |
| UMSKS | CURR(13,2) | Y | | unmapped | special G/L amount local |
| UMSKZ | CHAR(2) | Y | | unmapped | special G/L tax code |

### BSID
- grain: one row per open customer line item (AR open items — shared with FI-AR section)
- fsdm_anchor: fct_journal (open AR items)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BUKRS | CHAR(4) | N | PK | n_company_code_sk | company code |
| KUNNR | CHAR(10) | N | PK | n_customer_sk | customer |
| BELNR | CHAR(10) | N | PK | n_doc_no | document number |
| GJAHR | NUMC(4) | N | PK | n_fisc_year | fiscal year |
| BUZEI | NUMC(3) | N | PK | n_doc_line | line item |
| SHKZG | CHAR(1) | N | | n_dr_cr_flag | debit/credit |
| HKONT | CHAR(10) | N | | n_gl_account_sk | G/L account |
| WRBTR | CURR(13,2) | N | | n_amount_doc_ccy | amount doc crcy |
| DMBTR | CURR(13,2) | N | | n_amount_func_ccy | amount local |
| WMWST | CURR(13,2) | Y | | n_tax_amount_doc_ccy | tax |
| MWSKZ | CHAR(2) | Y | | n_tax_code_sk | tax code |
| ZFBDT | DATS(8) | Y | | d_baseline_date | baseline date |
| ZBD1T | NUMC(3) | Y | | unmapped | discount days 1 |
| ZBD1P | DEC(5,2) | Y | | unmapped | discount % 1 |
| ZBD2T | NUMC(3) | Y | | unmapped | discount days 2 |
| ZBD2P | DEC(5,2) | Y | | unmapped | discount % 2 |
| ZBD3T | NUMC(3) | Y | | unmapped | net days |
| SKNTO | CURR(13,2) | Y | | unmapped | discount amount local |
| WSKTO | CURR(13,2) | Y | | unmapped | discount amount doc crcy |
| ZTERM | CHAR(2) | Y | | n_payment_terms_sk | payment terms |
| REBZG | CHAR(10) | Y | | n_invoice_doc | invoice doc |
| XBLNR | CHAR(16) | Y | | n_ref_doc_no | reference document |
| ZUONR | CHAR(18) | Y | | n_assignment | assignment |
| GSBER | CHAR(4) | Y | | n_bus_area_sk | business area |
| BLDAT | DATS(8) | N | | d_doc_date | document date |
| BUDAT | DATS(8) | N | | d_posting_date | posting date |
| WAERS | CUKY C(5) | N | | n_doc_crcy_sk | currency |
| BLART | CHAR(2) | N | | n_doc_type_sk | document type |
| XREF1 | CHAR(12) | Y | | unmapped | reference key 1 |
| XREF2 | CHAR(12) | Y | | unmapped | reference key 2 |
| XREF3 | CHAR(20) | Y | | unmapped | reference key 3 |
| HBKID | CHAR(3) | Y | | unmapped | house bank |
| HKTID | CHAR(5) | Y | | unmapped | house bank account |
| ZLSPR | CHAR(1) | Y | | unmapped | payment block |
| PSWSL | CHAR(10) | Y | | unmapped | object currency key |
| PSWBT | CURR(13,2) | Y | | unmapped | object currency amount |
| KOSTL | CHAR(10) | Y | | n_cost_center_sk | cost center |

### BSAD
- grain: one row per cleared customer line item (AR cleared items — shared)
- fsdm_anchor: fct_journal (cleared AR items)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BUKRS | CHAR(4) | N | PK | n_company_code_sk | company code |
| KUNNR | CHAR(10) | N | PK | n_customer_sk | customer |
| BELNR | CHAR(10) | N | PK | n_doc_no | document number |
| GJAHR | NUMC(4) | N | PK | n_fisc_year | fiscal year |
| BUZEI | NUMC(3) | N | PK | n_doc_line | line item |
| SHKZG | CHAR(1) | N | | n_dr_cr_flag | debit/credit |
| HKONT | CHAR(10) | N | | n_gl_account_sk | G/L account |
| WRBTR | CURR(13,2) | N | | n_amount_doc_ccy | amount doc crcy |
| DMBTR | CURR(13,2) | N | | n_amount_func_ccy | amount local |
| WMWST | CURR(13,2) | Y | | n_tax_amount_doc_ccy | tax |
| MWSKZ | CHAR(2) | Y | | n_tax_code_sk | tax code |
| ZFBDT | DATS(8) | Y | | d_baseline_date | baseline date |
| ZTERM | CHAR(2) | Y | | n_payment_terms_sk | payment terms |
| REBZG | CHAR(10) | Y | | n_invoice_doc | invoice doc |
| XBLNR | CHAR(16) | Y | | n_ref_doc_no | reference document |
| ZUONR | CHAR(18) | Y | | n_assignment | assignment |
| GSBER | CHAR(4) | Y | | n_bus_area_sk | business area |
| BLDAT | DATS(8) | N | | d_doc_date | document date |
| BUDAT | DATS(8) | N | | d_posting_date | posting date |
| WAERS | CUKY C(5) | N | | n_doc_crcy_sk | currency |
| BLART | CHAR(2) | N | | n_doc_type_sk | document type |
| AUGBL | CHAR(10) | N | | n_clearing_doc | clearing document |
| AUGDT | DATS(8) | N | | d_clearing_date | clearing date |
| AUGGJ | NUMC(4) | Y | | unmapped | clearing year |
| XREF1 | CHAR(12) | Y | | unmapped | reference key 1 |
| XREF2 | CHAR(12) | Y | | unmapped | reference key 2 |
| XREF3 | CHAR(20) | Y | | unmapped | reference key 3 |
| HBKID | CHAR(3) | Y | | unmapped | house bank |
| HKTID | CHAR(5) | Y | | unmapped | house bank account |
| ZLSPR | CHAR(1) | Y | | unmapped | payment block |
| PSWSL | CHAR(10) | Y | | unmapped | object currency key |
| PSWBT | CURR(13,2) | Y | | unmapped | object currency amount |
| KOSTL | CHAR(10) | Y | | n_cost_center_sk | cost center |

### WITH_ITEM
- grain: one row per withholding tax line item of an FI document
- fsdm_anchor: fct_journal (withholding tax lines)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BUKRS | CHAR(4) | N | PK | n_company_code_sk | company code |
| BELNR | CHAR(10) | N | PK | n_doc_no | document number |
| GJAHR | NUMC(4) | N | PK | n_fisc_year | fiscal year |
| BUZEI | NUMC(3) | N | PK | n_doc_line | line item |
| WT_KEY | CHAR(2) | N | PK | n_wht_key_sk | withholding tax key |
| WITHT | CHAR(2) | N | | n_wht_type_sk | withholding tax type |
| QSREC | CHAR(2) | Y | | unmapped | receipt type |
| QLAND | CHAR(3) | Y | | n_wht_country_sk | withholding tax country |
| WTSTCD | CHAR(18) | Y | | unmapped | tax number of payee |
| QSSKZ | CHAR(1) | Y | | unmapped | withholding tax indicator |
| LIFNR | CHAR(10) | Y | FK(LFA1) | n_vendor_sk | vendor |
| KUNNR | CHAR(10) | Y | FK(KNA1) | n_customer_sk | customer |
| HKONT | CHAR(10) | Y | | n_gl_account_sk | G/L account |
| SHKZG | CHAR(1) | Y | | n_dr_cr_flag | debit/credit |
| BASAMOUNT | CURR(15,2) | Y | | n_wht_base_amount | withholding tax base amount |
| WMWST | CURR(13,2) | Y | | n_wht_amount_doc_ccy | withholding tax amount doc crcy |
| MWSTS | CURR(13,2) | Y | | n_wht_amount_func_ccy | withholding tax amount local |
| AUTOBN | CHAR(10) | Y | | unmapped | document for automatic clearing |
| XMANU | CHAR(1) | Y | | unmapped | flag: manual withholding tax |
| XOPFI | CHAR(1) | Y | | unmapped | flag: open item management |
| SPRAS | CHAR(1) | Y | | unmapped | language |
| WT_EXRT | DEC(9,5) | Y | | unmapped | exchange rate |
| WT_EXDF | DATS(8) | Y | | unmapped | exchange rate date |
| WT_WITHCD | CHAR(2) | Y | | unmapped | withholding tax code |
| DENOM | DEC(5,0) | Y | | unmapped | denominator |
| XREF1 | CHAR(12) | Y | | unmapped | reference key 1 |
| XREF2 | CHAR(12) | Y | | unmapped | reference key 2 |
| XREF3 | CHAR(20) | Y | | unmapped | reference key 3 |
| BUPLA | CHAR(4) | Y | | unmapped | business place |
| TXJCD | CHAR(15) | Y | | n_tax_jurisdiction_sk | tax jurisdiction |
| KOART | CHAR(1) | Y | | unmapped | account type |
| WT_SUBJCT | CHAR(1) | Y | | unmapped | flag: subject to withholding tax |
| WT_DUMMY | CHAR(1) | Y | | unmapped | flag: statistical |
| WT_NODED | CHAR(1) | Y | | unmapped | flag: no deduction |
| WT_NOADV | CHAR(1) | Y | | unmapped | flag: no advance return |
| WT_EXNEG | CHAR(1) | Y | | unmapped | flag: negative amount allowed |
| WT_RATED | DEC(7,4) | Y | | unmapped | withholding tax rate |
| WT_QSSHH | CURR(13,2) | Y | | unmapped | base amount reduced |
| WT_WTEXRS | CHAR(1) | Y | | unmapped | flag: exchange rate for WHT |

### KNC3
- grain: one row per customer / company code / fiscal year — customer transaction turnover (AP-side usage for vendor analog KNC1)
- fsdm_anchor: fct_event (turnover/aging aggregates)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BUKRS | CHAR(4) | N | PK | n_company_code_sk | company code |
| KUNNR | CHAR(10) | N | PK | n_customer_sk | customer |
| GJAHR | NUMC(4) | N | PK | n_fisc_year | fiscal year |
| UM cta | CURR(15,2) | Y | | n_turnover | total turnover |
| UMSAV | CURR(15,2) | Y | | n_opening_balance | opening balance |
| UMSAL | CURR(15,2) | Y | | n_closing_balance | closing balance |
| UM01S | CURR(15,2) | Y | | unmapped | period 01 debit |
| UM01H | CURR(15,2) | Y | | unmapped | period 01 credit |
| UM02S | CURR(15,2) | Y | | unmapped | period 02 debit |
| UM02H | CURR(15,2) | Y | | unmapped | period 02 credit |
| UM03S | CURR(15,2) | Y | | unmapped | period 03 debit |
| UM03H | CURR(15,2) | Y | | unmapped | period 03 credit |
| UM04S | CURR(15,2) | Y | | unmapped | period 04 debit |
| UM04H | CURR(15,2) | Y | | unmapped | period 04 credit |
| UM05S | CURR(15,2) | Y | | unmapped | period 05 debit |
| UM05H | CURR(15,2) | Y | | unmapped | period 05 credit |
| UM06S | CURR(15,2) | Y | | unmapped | period 06 debit |
| UM06H | CURR(15,2) | Y | | unmapped | period 06 credit |
| UM07S | CURR(15,2) | Y | | unmapped | period 07 debit |
| UM07H | CURR(15,2) | Y | | unmapped | period 07 credit |
| UM08S | CURR(15,2) | Y | | unmapped | period 08 debit |
| UM08H | CURR(15,2) | Y | | unmapped | period 08 credit |
| UM09S | CURR(15,2) | Y | | unmapped | period 09 debit |
| UM09H | CURR(15,2) | Y | | unmapped | period 09 credit |
| UM10S | CURR(15,2) | Y | | unmapped | period 10 debit |
| UM10H | CURR(15,2) | Y | | unmapped | period 10 credit |
| UM11S | CURR(15,2) | Y | | unmapped | period 11 debit |
| UM11H | CURR(15,2) | Y | | unmapped | period 11 credit |
| UM12S | CURR(15,2) | Y | | unmapped | period 12 debit |
| UM12H | CURR(15,2) | Y | | unmapped | period 12 credit |
| UM13S | CURR(15,2) | Y | | unmapped | period 13 debit |
| UM13H | CURR(15,2) | Y | | unmapped | period 13 credit |
| UM14S | CURR(15,2) | Y | | unmapped | period 14 debit |
| UM14H | CURR(15,2) | Y | | unmapped | period 14 credit |
| UM15S | CURR(15,2) | Y | | unmapped | period 15 debit |
| UM15H | CURR(15,2) | Y | | unmapped | period 15 credit |
| UM16S | CURR(15,2) | Y | | unmapped | period 16 debit |
| UM16H | CURR(15,2) | Y | | unmapped | period 16 credit |
| WAERS | CUKY C(5) | Y | | n_crcy_sk | currency |
| UMMSL | CURR(15,2) | Y | | unmapped | special G/L turnover |

### T001W
- grain: one row per plant (branch) master
- fsdm_anchor: dim_org_unit
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| WERKS | CHAR(4) | N | PK | n_plant_sk | plant |
| NAME1 | CHAR(30) | Y | | n_org_name | plant name |
| BWKEY | CHAR(4) | Y | FK(T001K) | n_valuation_area_sk | valuation area |
| BETRP | CHAR(1) | Y | | unmapped | flag: separate valuation |
| VLFKZ | CHAR(1) | Y | | unmapped | calendar key |
| SPRAS | CHAR(1) | Y | | unmapped | language |
| ADRNR | CHAR(10) | Y | | n_address_sk | address number |
| PSTLZ | CHAR(10) | Y | | unmapped | postal code |
| ORT01 | CHAR(35) | Y | | n_city | city |
| LAND1 | CHAR(3) | Y | | n_country_sk | country |
| REGIO | CHAR(3) | Y | | n_region_sk | region |
| STRAS | CHAR(60) | Y | | n_street | street |
| TEL_NUMBER | CHAR(16) | Y | | unmapped | telephone |
| WERKS_L | CHAR(4) | Y | | unmapped | long plant |
| KUNNR_WE | CHAR(10) | Y | | unmapped | customer of plant |
| LIFNR_WE | CHAR(10) | Y | | unmapped | vendor of plant |
| ABTNR | CHAR(4) | Y | | unmapped | department |
| INGRP | CHAR(3) | Y | | unmapped | planning plant group |
| XLOEV | CHAR(1) | Y | | unmapped | deletion flag |
| EKORG | CHAR(4) | Y | | unmapped | purchasing org |
| VLPMA | CHAR(10) | Y | | unmapped | default storage location |
| GSBER | CHAR(4) | Y | | unmapped | business area |
| FABKL | CHAR(2) | Y | | unmapped | factory calendar |
| TXJCD | CHAR(15) | Y | | n_tax_jurisdiction_sk | tax jurisdiction |
| STCEG | CHAR(18) | Y | | unmapped | VAT number |
| DWERK | CHAR(4) | Y | | unmapped | supplying plant |
| SPERR | CHAR(1) | Y | | unmapped | posting lock |
| MEINS | UNIT C(3) | Y | | unmapped | unit |
| VSTEL | CHAR(2) | Y | | unmapped | shipping point |

## Module: FI-AR (Accounts Receivable)
### KNA1
- grain: one row per customer (general section, client level)
- fsdm_anchor: dim_org_unit (customer dimension feed)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| KUNNR | CHAR(10) | N | PK | n_customer_sk | customer number |
| NAME1 | CHAR(35) | Y | | n_customer_name | name |
| NAME2 | CHAR(35) | Y | | unmapped | name 2 |
| NAME3 | CHAR(35) | Y | | unmapped | name 3 |
| NAME4 | CHAR(35) | Y | | unmapped | name 4 |
| SORTL | CHAR(10) | Y | | unmapped | sort field |
| STCD1 | CHAR(16) | Y | | unmapped | tax number 1 |
| STCD2 | CHAR(11) | Y | | unmapped | tax number 2 |
| STCD3 | CHAR(18) | Y | | unmapped | tax number 3 |
| STCD4 | CHAR(18) | Y | | unmapped | tax number 4 |
| STCD5 | CHAR(60) | Y | | unmapped | tax number 5 |
| STCEG | CHAR(18) | Y | | unmapped | VAT registration number |
| ANRED | CHAR(15) | Y | | unmapped | title |
| KONZS | CHAR(10) | Y | | unmapped | search term |
| VBUND | CHAR(12) | Y | | unmapped | trading partner co code |
| BAHNS | CHAR(15) | Y | | unmapped | railway |
| BANKS | CHAR(3) | Y | | unmapped | bank country |
| BANKL | CHAR(15) | Y | | unmapped | bank key |
| BANKN | CHAR(18) | Y | | unmapped | bank account |
| KOCHK | CHAR(2) | Y | | unmapped | check digit |
| PSTLZ | CHAR(10) | Y | | unmapped | postal code |
| ORT01 | CHAR(35) | Y | | n_city | city |
| ORT02 | CHAR(35) | Y | | unmapped | city 2 |
| PFACH | CHAR(10) | Y | | unmapped | PO box |
| PSTL2 | CHAR(10) | Y | | unmapped | PO box postal code |
| LAND1 | CHAR(3) | Y | | n_country_sk | country |
| REGIO | CHAR(3) | Y | | n_region_sk | region |
| STRAS | CHAR(60) | Y | | n_street | street |
| ADRNR | CHAR(10) | Y | | n_address_sk | address number |
| MCOD1 | CHAR(25) | Y | | unmapped | search term 1 |
| MCOD3 | CHAR(25) | Y | | unmapped | search term 3 |
| SPRAS | CHAR(1) | Y | | unmapped | language |
| TELF1 | CHAR(16) | Y | | unmapped | telephone 1 |
| TELF2 | CHAR(16) | Y | | unmapped | telephone 2 |
| TELFX | CHAR(30) | Y | | unmapped | fax |
| TELTX | CHAR(30) | Y | | unmapped | teletex |
| DATLT | DATS(8) | Y | | unmapped | data exchange date |
| KONTO | CHAR(10) | Y | | unmapped | short key |
| LIFNR | CHAR(10) | Y | | unmapped | vendor number at customer |
| KUNNR_A | CHAR(10) | Y | | unmapped | old customer number |
| JMZAH | NUMC(4) | Y | | unmapped | annual number of employees |
| JMDatum | DATS(8) | Y | | unmapped | date of foundation |
| BAHNE | CHAR(15) | Y | | unmapped | express station |
| LFABC | CHAR(1) | Y | | unmapped | ABC indicator |
| WEBTR | CURR(15,2) | Y | | unmapped | GR/IR tolerance |
| XAUSZ | CHAR(1) | Y | | unmapped | clearing without tax flag |
| XEDIP | CHAR(1) | Y | | unmapped | EDI flag |
| XLOEV | CHAR(1) | Y | | unmapped | deletion flag |
| XZEMP | CHAR(1) | Y | | unmapped | payment notice flag |
| SPERR | CHAR(1) | Y | | unmapped | central posting block |
| LNRZA | CHAR(8) | Y | | unmapped | alternative payer |
| ZWELS | CHAR(15) | Y | | unmapped | payment methods |
| XVERM | CHAR(1) | Y | | unmapped | dunning flag |
| KULTG | CHAR(2) | Y | | unmapped | dunning procedure |
| MAHN1 | CHAR(1) | Y | | unmapped | dunning level 1 |
| MAHN2 | CHAR(1) | Y | | unmapped | dunning level 2 |
| MAHN3 | CHAR(1) | Y | | unmapped | dunning level 3 |
| ZINDT | DATS(8) | Y | | unmapped | dunning from date |
| DATLZ | DATS(8) | Y | | unmapped | last dunning date |
| XDEZV | CHAR(1) | Y | | unmapped | individual dunning flag |
| ZUAWA | CHAR(3) | Y | | unmapped | payment sorting key |
| FDGRP | CHAR(4) | Y | | unmapped | financial statement group |
| BUSAB | CHAR(2) | Y | | unmapped | accounting clerk |
| AKONT | CHAR(10) | Y | | unmapped | reconciliation account AR |
| LNBRK | CHAR(2) | Y | | unmapped | head office |
| ZTERM | CHAR(2) | Y | | unmapped | payment terms |
| REPRF | CHAR(30) | Y | | unmapped | email |
| TOGRU | CHAR(4) | Y | | unmapped | tolerance group |
| HBKID | CHAR(3) | Y | | unmapped | house bank |
| XPORE | CHAR(1) | Y | | unmapped | one-time account flag |
| X chic | CHAR(1) | Y | | unmapped | central data flag |
| QSSYS | CHAR(4) | Y | | unmapped | QM system |
| KRAUS | CHAR(10) | Y | | unmapped | external customer number |
| FITYP | CHAR(2) | Y | | unmapped | tax type |
| STGDL | CHAR(17) | Y | | unmapped | tax liability account |
| NODEL | CHAR(1) | Y | | unmapped | no deletion flag |
| VSBED | CHAR(2) | Y | | unmapped | shipping conditions |
| INCO1 | CHAR(3) | Y | | unmapped | incoterms 1 |
| INCO2 | CHAR(28) | Y | | unmapped | incoterms 2 |
| INCO3_L | CHAR(70) | Y | | unmapped | incoterms location long |
| LFURL | CHAR(255) | Y | | unmapped | customer URL |
| J_1KFREPRE | CHAR(40) | Y | | unmapped | representative |
| J_1KFTBUS | CHAR(40) | Y | | unmapped | business type |
| J_1KFTIND | CHAR(40) | Y | | unmapped | industry |
| CRIT | CHAR(2) | Y | | unmapped | scoring criterion |
| SBGRP | CHAR(4) | Y | | unmapped | subgroup |
| XSKLF | CHAR(1) | Y | | unmapped | withholding tax exemption |
| QLAND | CHAR(3) | Y | | unmapped | withholding tax country |
| BLNKZ | CHAR(1) | Y | | unmapped | blank key |
| MINDK | CHAR(1) | Y | | unmapped | reminder block |
| PSOCK | CHAR(2) | Y | | unmapped | payment lock |
| XEIGN | CHAR(1) | Y | | unmapped | flag: own payment |
| XVERM_L | CHAR(1) | Y | | unmapped | long dunning flag |
| STCDT | CHAR(2) | Y | | unmapped | tax number type |
| STCD6 | CHAR(60) | Y | | unmapped | tax number 6 |
| XKREDIT | CHAR(1) | Y | | unmapped | flag: credit customer |
| KVKZK | CHAR(1) | Y | | unmapped | credit control area key |
| KALSK | CHAR(2) | Y | | unmapped | account assignment group |
| WAERS | CUKY C(5) | Y | | n_crcy_sk | currency |
| XDEZV_L | CHAR(1) | Y | | unmapped | long individual dunning flag |

### KNB1
- grain: one row per customer / company code (company-code section)
- fsdm_anchor: dim_org_unit (customer-company attributes) / fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BUKRS | CHAR(4) | N | PK | n_company_code_sk | company code |
| KUNNR | CHAR(10) | N | PK | n_customer_sk | customer |
| AKONT | CHAR(10) | Y | | n_recon_account_sk | reconciliation account AR |
| XVERM | CHAR(1) | Y | | unmapped | dunning flag |
| ZUAWA | CHAR(3) | Y | | unmapped | payment sorting key |
| FDGRP | CHAR(4) | Y | | unmapped | financial statement group |
| BUSAB | CHAR(2) | Y | | unmapped | accounting clerk |
| XLOEV | CHAR(1) | Y | | unmapped | deletion flag |
| ZTERM | CHAR(2) | Y | | unmapped | payment terms |
| REPRF | CHAR(30) | Y | | unmapped | email |
| TOGRU | CHAR(4) | Y | | unmapped | tolerance group |
| HBKID | CHAR(3) | Y | | unmapped | house bank |
| XPORE | CHAR(1) | Y | | unmapped | one-time account flag |
| ZWELS | CHAR(15) | Y | | unmapped | payment methods |
| LNRZE | CHAR(10) | Y | | unmapped | alternative payer in co code |
| WEBTR | CURR(13,2) | Y | | unmapped | GR/IR clearing amount |
| XDEZV | CHAR(1) | Y | | unmapped | individual dunning flag |
| KULTG | CHAR(2) | Y | | unmapped | dunning procedure |
| MAHN1 | CHAR(1) | Y | | unmapped | dunning level 1 |
| MAHN2 | CHAR(1) | Y | | unmapped | dunning level 2 |
| MAHN3 | CHAR(1) | Y | | unmapped | dunning level 3 |
| ZINDT | DATS(8) | Y | | unmapped | dunning from date |
| DATLZ | DATS(8) | Y | | unmapped | last dunning run date |
| XAUSZ | CHAR(1) | Y | | unmapped | clearing without tax flag |
| SPERR | CHAR(1) | Y | | unmapped | posting block |
| XEDIP | CHAR(1) | Y | | unmapped | EDI flag |
| XZEMP | CHAR(1) | Y | | unmapped | payment notice flag |
| PSKTO | CHAR(10) | Y | | unmapped | cash discount clearing account |
| QSSYS | CHAR(4) | Y | | unmapped | QM system |
| XVERB | CHAR(1) | Y | | unmapped | payment advice by EDI |
| MGRUP | CHAR(3) | Y | | unmapped | customer account group |
| BKONT | CHAR(10) | Y | | unmapped | alternative recon account |
| ALTKN | CHAR(10) | Y | | unmapped | previous master record |
| ZGRUP | CHAR(3) | Y | | unmapped | group key |
| UZAWE | NUMC(2) | Y | | unmapped | payment method supplement |
| HBKID_L | CHAR(3) | Y | | unmapped | long house bank |
| XBUSX | CHAR(1) | Y | | unmapped | flag: business partner data |
| XKRED | CHAR(1) | Y | | unmapped | credit flag per co code |

### KNBK
- grain: one row per customer / bank country / bank key (customer bank details)
- fsdm_anchor: fsi_d_contract (payment/bank attributes feed)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| KUNNR | CHAR(10) | N | PK | n_customer_sk | customer |
| BANKS | CHAR(3) | N | PK | n_bank_country_sk | bank country |
| BANKL | CHAR(15) | N | PK | n_bank_key_sk | bank key |
| BANKN | CHAR(18) | Y | | n_bank_account | bank account number |
| KOCHK | CHAR(2) | Y | | unmapped | check digit |
| BKREF | CHAR(30) | Y | | unmapped | bank reference |
| XEZER | CHAR(1) | Y | | unmapped | certificate flag |
| DATLZ | DATS(8) | Y | | unmapped | valid-from |
| DATBI | DATS(8) | Y | | unmapped | valid-to |
| BKTTX | CHAR(30) | Y | | unmapped | bank name supplement |
| XLOEV | CHAR(1) | Y | | unmapped | deletion flag |
| ERDAT | DATS(8) | Y | | ts_created | creation date |
| ERNAM | CHAR(12) | Y | | unmapped | created by |
| ZINDT | DATS(8) | Y | | unmapped | change date |
| ZAVNE | CHAR(10) | Y | | unmapped | changed by |
| XBANK | CHAR(1) | Y | | unmapped | bank details maintained flag |
| XKOEX | CHAR(1) | Y | | unmapped | account check flag |
| IBAN | CHAR(34) | Y | | n_iban | IBAN |
| SWIFT | CHAR(11) | Y | | unmapped | SWIFT/BIC |
| BANKN_L | CHAR(18) | Y | | unmapped | long account number |
| PMPRI | CHAR(1) | Y | | unmapped | primary bank flag |

### BSIS
- grain: one row per open customer line item in secondary index (AR open items, posting-view)
- fsdm_anchor: fct_journal (open AR items)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BUKRS | CHAR(4) | N | PK | n_company_code_sk | company code |
| KUNNR | CHAR(10) | N | PK | n_customer_sk | customer |
| BELNR | CHAR(10) | N | PK | n_doc_no | document number |
| GJAHR | NUMC(4) | N | PK | n_fisc_year | fiscal year |
| BUZEI | NUMC(3) | N | PK | n_doc_line | line item |
| SHKZG | CHAR(1) | N | | n_dr_cr_flag | debit/credit |
| HKONT | CHAR(10) | N | | n_gl_account_sk | G/L account |
| WRBTR | CURR(13,2) | N | | n_amount_doc_ccy | amount doc crcy |
| DMBTR | CURR(13,2) | N | | n_amount_func_ccy | amount local |
| WMWST | CURR(13,2) | Y | | n_tax_amount_doc_ccy | tax |
| MWSKZ | CHAR(2) | Y | | n_tax_code_sk | tax code |
| ZFBDT | DATS(8) | Y | | d_baseline_date | baseline date |
| ZTERM | CHAR(2) | Y | | n_payment_terms_sk | payment terms |
| REBZG | CHAR(10) | Y | | n_invoice_doc | invoice doc |
| XBLNR | CHAR(16) | Y | | n_ref_doc_no | reference document |
| ZUONR | CHAR(18) | Y | | n_assignment | assignment |
| GSBER | CHAR(4) | Y | | n_bus_area_sk | business area |
| BLDAT | DATS(8) | N | | d_doc_date | document date |
| BUDAT | DATS(8) | N | | d_posting_date | posting date |
| WAERS | CUKY C(5) | N | | n_doc_crcy_sk | currency |
| BLART | CHAR(2) | N | | n_doc_type_sk | document type |
| XREF1 | CHAR(12) | Y | | unmapped | reference key 1 |
| XREF2 | CHAR(12) | Y | | unmapped | reference key 2 |
| XREF3 | CHAR(20) | Y | | unmapped | reference key 3 |
| HBKID | CHAR(3) | Y | | unmapped | house bank |
| HKTID | CHAR(5) | Y | | unmapped | house bank account |
| ZLSPR | CHAR(1) | Y | | unmapped | payment block |
| PSWSL | CHAR(10) | Y | | unmapped | object currency key |
| PSWBT | CURR(13,2) | Y | | unmapped | object currency amount |

### BSAS
- grain: one row per cleared customer line item (AR cleared items, posting-view)
- fsdm_anchor: fct_journal (cleared AR items)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BUKRS | CHAR(4) | N | PK | n_company_code_sk | company code |
| KUNNR | CHAR(10) | N | PK | n_customer_sk | customer |
| BELNR | CHAR(10) | N | PK | n_doc_no | document number |
| GJAHR | NUMC(4) | N | PK | n_fisc_year | fiscal year |
| BUZEI | NUMC(3) | N | PK | n_doc_line | line item |
| SHKZG | CHAR(1) | N | | n_dr_cr_flag | debit/credit |
| HKONT | CHAR(10) | N | | n_gl_account_sk | G/L account |
| WRBTR | CURR(13,2) | N | | n_amount_doc_ccy | amount doc crcy |
| DMBTR | CURR(13,2) | N | | n_amount_func_ccy | amount local |
| WMWST | CURR(13,2) | Y | | n_tax_amount_doc_ccy | tax |
| MWSKZ | CHAR(2) | Y | | n_tax_code_sk | tax code |
| ZFBDT | DATS(8) | Y | | d_baseline_date | baseline date |
| ZTERM | CHAR(2) | Y | | n_payment_terms_sk | payment terms |
| REBZG | CHAR(10) | Y | | n_invoice_doc | invoice doc |
| XBLNR | CHAR(16) | Y | | n_ref_doc_no | reference document |
| ZUONR | CHAR(18) | Y | | n_assignment | assignment |
| GSBER | CHAR(4) | Y | | n_bus_area_sk | business area |
| BLDAT | DATS(8) | N | | d_doc_date | document date |
| BUDAT | DATS(8) | N | | d_posting_date | posting date |
| WAERS | CUKY C(5) | N | | n_doc_crcy_sk | currency |
| BLART | CHAR(2) | N | | n_doc_type_sk | document type |
| AUGBL | CHAR(10) | N | | n_clearing_doc | clearing document |
| AUGDT | DATS(8) | N | | d_clearing_date | clearing date |
| AUGGJ | NUMC(4) | Y | | unmapped | clearing year |
| XREF1 | CHAR(12) | Y | | unmapped | reference key 1 |
| XREF2 | CHAR(12) | Y | | unmapped | reference key 2 |
| XREF3 | CHAR(20) | Y | | unmapped | reference key 3 |
| HBKID | CHAR(3) | Y | | unmapped | house bank |
| HKTID | CHAR(5) | Y | | unmapped | house bank account |
| ZLSPR | CHAR(1) | Y | | unmapped | payment block |
| PSWSL | CHAR(10) | Y | | unmapped | object currency key |
| PSWBT | CURR(13,2) | Y | | unmapped | object currency amount |

### KNC1
- grain: one row per customer / company code / fiscal year — customer/vendor turnover (vendor-side analog of KNC3)
- fsdm_anchor: fct_event (turnover/aging aggregates)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BUKRS | CHAR(4) | N | PK | n_company_code_sk | company code |
| KUNNR | CHAR(10) | N | PK | n_customer_sk | account (customer or vendor) |
| GJAHR | NUMC(4) | N | PK | n_fisc_year | fiscal year |
| UM cta | CURR(15,2) | Y | | n_turnover | total turnover |
| UMSAV | CURR(15,2) | Y | | n_opening_balance | opening balance |
| UMSAL | CURR(15,2) | Y | | n_closing_balance | closing balance |
| UM01S..UM16S | CURR(15,2) | Y | | unmapped | period 01-16 debit postings (16 fields) |
| UM01H..UM16H | CURR(15,2) | Y | | unmapped | period 01-16 credit postings (16 fields) |
| WAERS | CUKY C(5) | Y | | n_crcy_sk | currency |
| UMMSL | CURR(15,2) | Y | | unmapped | special G/L turnover |

### FD10N aging sources (AR/AP customer aging)
- grain: FD10N is a report, not a table; aging is sourced from open item tables + customer turnover
- fsdm_anchor: fct_event (aging buckets)
- source tables: BSID/BSID open items (AR), BSIK open items (AP), BSAS/BSAD cleared, KNC1/KNC3 turnover; bucketing fields below are the effective FD10N input columns
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| KUNNR (BSID/BSIS) | CHAR(10) | N | PK | n_customer_sk | customer |
| BUKRS | CHAR(4) | N | PK | n_company_code_sk | company code |
| BELNR | CHAR(10) | N | PK | n_doc_no | document number |
| GJAHR | NUMC(4) | N | PK | n_fisc_year | fiscal year |
| BUZEI | NUMC(3) | N | PK | n_doc_line | line item |
| WRBTR | CURR(13,2) | N | | n_amount_doc_ccy | open amount doc crcy |
| DMBTR | CURR(13,2) | N | | n_amount_func_ccy | open amount local crcy |
| WAERS | CUKY C(5) | N | | n_doc_crcy_sk | currency |
| ZFBDT | DATS(8) | Y | | d_baseline_date | baseline date (aging anchor) |
| BUDAT | DATS(8) | N | | d_posting_date | posting date (aging anchor) |
| ZTERM | CHAR(2) | Y | | n_payment_terms_sk | payment terms |
| KNC1.UMSAL | CURR(15,2) | Y | | n_closing_balance | YTD closing balance |
| key date (report param) | DATS(8) | N | | d_aging_key_date | FD10N key date, drives bucket calc |

## Module: FI-AA (Asset Accounting)
### ANLA
- grain: one row per main asset number / company code / sub-number (asset master)
- fsdm_anchor: fct_position (asset positions) / dim_product (asset dimension)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BUKRS | CHAR(4) | N | PK | n_company_code_sk | company code |
| ANLN1 | CHAR(12) | N | PK | n_asset_sk | main asset number |
| ANLN2 | CHAR(4) | N | PK | n_sub_asset_sk | sub-number |
| GDLGRP | CHAR(4) | Y | | unmapped | group asset indicator |
| ANLKL | CHAR(8) | N | | n_asset_class_sk | asset class |
| TXT50 | CHAR(50) | Y | | n_asset_name | asset description |
| TXTLF | CHAR(60) | Y | | n_asset_desc_long | long description |
| MENGE | QUAN(13,3) | Y | | n_quantity | quantity |
| MEINS | UNIT C(3) | Y | | n_uom_sk | unit |
| SERGE | CHAR(18) | Y | | unmapped | serial number |
| STAND | CHAR(1) | Y | | unmapped | inventory number old |
| INVNR | CHAR(25) | Y | | unmapped | inventory number |
| INBDT | DATS(8) | Y | | d_capitalization_date | capitalization date |
| LIFNR | CHAR(10) | Y | FK(LFA1) | n_vendor_sk | vendor |
| LNRAN | CHAR(10) | Y | | unmapped | vendor old |
| KOSTL | CHAR(10) | Y | | n_cost_center_sk | cost center |
| WERKS | CHAR(4) | Y | FK(T001W) | n_plant_sk | plant |
| GSBER | CHAR(4) | Y | | n_bus_area_sk | business area |
| SEGMENT | CHAR(10) | Y | | n_segment_sk | segment |
| SPRAS | CHAR(1) | Y | | unmapped | language |
| XANLG | CHAR(1) | Y | | unmapped | group asset flag |
| Xciation | CHAR(1) | Y | | unmapped | deactivation flag |
| XDEAK | CHAR(1) | Y | | unmapped | deletion flag |
| AKTIV | CHAR(1) | Y | | unmapped | active flag |
| XFIXA | CHAR(1) | Y | | unmapped | flag: asset is fixed |
| HERST | CHAR(30) | Y | | unmapped | manufacturer |
| HERLD | CHAR(3) | Y | | unmapped | manufacturer country |
| TYPBZ | CHAR(10) | Y | | unmapped | manufacturer model |
| BAUJJ | NUMC(4) | Y | | unmapped | year of construction |
| BAUMM | CHAR(4) | Y | | unmapped | month of construction |
| KANSW | CURR(13,2) | Y | | n_acquisition_value | acquisition value |
| KANSW_L | CURR(13,2) | Y | | unmapped | acquisition value long |
| KINVZ | CHAR(1) | Y | | unmapped | investment support flag |
| INVZU | DATS(8) | Y | | unmapped | inventory last changed |
| ERDAT | DATS(8) | Y | | ts_created | creation date |
| ERNAM | CHAR(12) | Y | | unmapped | created by |
| AENAM | CHAR(12) | Y | | unmapped | changed by |
| AEDAT | DATS(8) | Y | | unmapped | change date |
| XANLN | CHAR(1) | Y | | unmapped | flag: line item display |
| ZUGDT | DATS(8) | Y | | d_retirement_date | retirement date |
| LIFNR2 | CHAR(10) | Y | | unmapped | lessor |
| LEAFI | CHAR(1) | Y | | unmapped | leasing flag |
| AKTIV_L | CHAR(1) | Y | | unmapped | long active flag |
| XFIXA_L | CHAR(1) | Y | | unmapped | long fixed flag |
| KOSTL_L | CHAR(10) | Y | | unmapped | long cost center |
| ANLN1_L | CHAR(12) | Y | | unmapped | long asset number |
| ANLN2_L | CHAR(4) | Y | | unmapped | long sub-number |
| WERKS_L | CHAR(4) | Y | | unmapped | long plant |
| MENGE_L | QUAN(13,3) | Y | | unmapped | long quantity |
| ANLHTXT | CHAR(40) | Y | | unmapped | asset header text |
| XOBJNR | CHAR(22) | Y | | unmapped | object number |
| GDLGRP_L | CHAR(4) | Y | | unmapped | long group asset |
| STORT | CHAR(10) | Y | | n_location_sk | location |

### ANLC
- grain: one row per asset / company code / fiscal year / depreciation area — annual values (depreciation, accumulated)
- fsdm_anchor: fct_position (asset valuation history)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BUKRS | CHAR(4) | N | PK | n_company_code_sk | company code |
| ANLN1 | CHAR(12) | N | PK | n_asset_sk | main asset number |
| ANLN2 | CHAR(4) | N | PK | n_sub_asset_sk | sub-number |
| AFABG | CHAR(2) | N | PK | n_depr_area_sk | depreciation area |
| GJAHR | NUMC(4) | N | PK | n_fisc_year | fiscal year |
| KANSW | CURR(13,2) | Y | | n_acquisition_value | acquisition value (year) |
| KANSW2 | CURR(13,2) | Y | | unmapped | acquisition value 2nd crcy |
| KANSW3 | CURR(13,2) | Y | | unmapped | acquisition value 3rd crcy |
| KANSW4 | CURR(13,2) | Y | | unmapped | acquisition value 4th crcy |
| KANSW5 | CURR(13,2) | Y | | unmapped | acquisition value 5th crcy |
| KINVZ | CURR(13,2) | Y | | unmapped | investment support |
| ANSWT | CURR(13,2) | Y | | n_additions_ytd | additions in year |
| ANSWT2 | CURR(13,2) | Y | | unmapped | additions 2nd crcy |
| ANSWT3 | CURR(13,2) | Y | | unmapped | additions 3rd crcy |
| ABGDT | DATS(8) | Y | | unmapped | first posting date in year |
| AFABG_L | CHAR(2) | Y | | unmapped | long depr area |
| KDEPR | CURR(13,2) | Y | | n_depreciation_ytd | ordinary depreciation year |
| KDEPR2 | CURR(13,2) | Y | | unmapped | depr 2nd crcy |
| KDEPR3 | CURR(13,2) | Y | | unmapped | depr 3rd crcy |
| KZDEPR | CURR(13,2) | Y | | unmapped | special depreciation |
| KZDEPR2 | CURR(13,2) | Y | | unmapped | special depr 2nd crcy |
| KZDEPR3 | CURR(13,2) | Y | | unmapped | special depr 3rd crcy |
| KPLAN | CURR(13,2) | Y | | n_planned_depr | planned depreciation |
| KAUFA | CURR(13,2) | Y | | n_accum_depr | accumulated depreciation |
| KAUFA2 | CURR(13,2) | Y | | unmapped | accum depr 2nd crcy |
| KAUFA3 | CURR(13,2) | Y | | unmapped | accum depr 3rd crcy |
| KSAFA | CURR(13,2) | Y | | unmapped | accum special depr |
| KNAFA | CURR(13,2) | Y | | unmapped | accum ordinary depr |
| KBAFA | CURR(13,2) | Y | | unmapped | accum bonus depr |
| KMAFA | CURR(13,2) | Y | | unmapped | manual accum depr |
| KBETR | CURR(13,2) | Y | | unmapped | book value end of year |
| KBETR2 | CURR(13,2) | Y | | n_book_value_2nd | book value 2nd crcy |
| KBETR3 | CURR(13,2) | Y | | unmapped | book value 3rd crcy |
| KANSW_L | CURR(13,2) | Y | | unmapped | long acquisition value |
| KDEPR_L | CURR(13,2) | Y | | unmapped | long depr |
| KAUFA_L | CURR(13,2) | Y | | unmapped | long accum depr |
| WAERS | CUKY C(5) | Y | | n_crcy_sk | currency |
| LIFNR | CHAR(10) | Y | | n_vendor_sk | vendor |
| KOSTL | CHAR(10) | Y | | n_cost_center_sk | cost center |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### ANEK
- grain: one row per asset line item (document header of AA postings)
- fsdm_anchor: fct_journal (AA postings feed via ACDOCA ANLN1/ANLN2)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BUKRS | CHAR(4) | N | PK | n_company_code_sk | company code |
| ANLN1 | CHAR(12) | N | PK | n_asset_sk | main asset number |
| ANLN2 | CHAR(4) | N | PK | n_sub_asset_sk | sub-number |
| GJAHR | NUMC(4) | N | PK | n_fisc_year | fiscal year |
| BELNR | CHAR(10) | N | PK | n_doc_no | asset document number |
| BUZEI | NUMC(3) | N | PK | n_doc_line | line item |
| AFABG | CHAR(2) | Y | | n_depr_area_sk | depreciation area |
| AUFNR | CHAR(12) | Y | | n_order_sk | order |
| KOSTL | CHAR(10) | Y | | n_cost_center_sk | cost center |
| GDLGRP | CHAR(4) | Y | | unmapped | group asset |
| XANLG | CHAR(1) | Y | | unmapped | group asset flag |
| ANBWA | CHAR(3) | Y | | n_asset_txn_type_sk | asset transaction type |
| BLDAT | DATS(8) | Y | | d_doc_date | document date |
| BUDAT | DATS(8) | Y | | d_posting_date | posting date |
| MONAT | NUMC(2) | Y | | n_fisc_period | period |
| LIFNR | CHAR(10) | Y | FK(LFA1) | n_vendor_sk | vendor |
| KUNNR | CHAR(10) | Y | FK(KNA1) | n_customer_sk | customer |
| HKONT | CHAR(10) | Y | | n_gl_account_sk | G/L account |
| WRBTR | CURR(13,2) | Y | | n_amount_doc_ccy | amount |
| WAERS | CUKY C(5) | Y | | n_doc_crcy_sk | currency |
| XREF1 | CHAR(12) | Y | | unmapped | reference key 1 |
| XREF2 | CHAR(12) | Y | | unmapped | reference key 2 |
| XREF3 | CHAR(20) | Y | | unmapped | reference key 3 |
| ZUONR | CHAR(18) | Y | | n_assignment | assignment |
| ERDAT | DATS(8) | Y | | ts_created | creation date |
| ERNAM | CHAR(12) | Y | | unmapped | created by |
| AENAM | CHAR(12) | Y | | unmapped | changed by |
| AEDAT | DATS(8) | Y | | unmapped | change date |
| STBLG | CHAR(10) | Y | | n_reversal_doc | reversal document |
| STJAH | NUMC(4) | Y | | unmapped | reversal year |
| XSTOV | CHAR(1) | Y | | unmapped | reversal flag |
| AWORG | CHAR(10) | Y | | n_source_sys_sk | origin |
| OBJNR | CHAR(22) | Y | | n_object_sk | object number |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### ANEP
- grain: one row per asset / depreciation area / fiscal year / period — period depreciation values (cost center postings)
- fsdm_anchor: fct_position (period asset positions) / fct_journal (AA cost postings)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BUKRS | CHAR(4) | N | PK | n_company_code_sk | company code |
| ANLN1 | CHAR(12) | N | PK | n_asset_sk | main asset number |
| ANLN2 | CHAR(4) | N | PK | n_sub_asset_sk | sub-number |
| AFABG | CHAR(2) | N | PK | n_depr_area_sk | depreciation area |
| GJAHR | NUMC(4) | N | PK | n_fisc_year | fiscal year |
| MONAT | NUMC(2) | N | PK | n_fisc_period | period |
| KOSTL | CHAR(10) | Y | PK | n_cost_center_sk | cost center |
| KDEPR | CURR(13,2) | Y | | n_depreciation_period | ordinary depreciation period |
| KDEPR2 | CURR(13,2) | Y | | unmapped | depr 2nd crcy |
| KDEPR3 | CURR(13,2) | Y | | unmapped | depr 3rd crcy |
| KZDEPR | CURR(13,2) | Y | | n_special_depr_period | special depreciation period |
| KZDEPR2 | CURR(13,2) | Y | | unmapped | special depr 2nd crcy |
| KZDEPR3 | CURR(13,2) | Y | | unmapped | special depr 3rd crcy |
| KAUFA | CURR(13,2) | Y | | n_accum_depr_period | accumulated depreciation |
| KAUFA2 | CURR(13,2) | Y | | unmapped | accum depr 2nd crcy |
| KAUFA3 | CURR(13,2) | Y | | unmapped | accum depr 3rd crcy |
| KBETR | CURR(13,2) | Y | | n_book_value_period | book value at period end |
| KBETR2 | CURR(13,2) | Y | | unmapped | book value 2nd crcy |
| KBETR3 | CURR(13,2) | Y | | unmapped | book value 3rd crcy |
| KANSW | CURR(13,2) | Y | | n_acquisition_period | acquisition value period |
| KINVZ | CURR(13,2) | Y | | unmapped | investment support period |
| WAERS | CUKY C(5) | Y | | n_crcy_sk | currency |
| KPLAN | CURR(13,2) | Y | | unmapped | planned depreciation period |
| KSAFA | CURR(13,2) | Y | | unmapped | accum special depr period |
| KNAFA | CURR(13,2) | Y | | unmapped | accum ordinary depr period |
| KBAFA | CURR(13,2) | Y | | unmapped | accum bonus depr period |
| KMAFA | CURR(13,2) | Y | | unmapped | manual accum depr period |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### ANKT
- grain: one row per asset class / company code — asset class master
- fsdm_anchor: dim_product (asset class dimension)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BUKRS | CHAR(4) | N | PK | n_company_code_sk | company code |
| ANLKL | CHAR(8) | N | PK | n_asset_class_sk | asset class |
| KTANSW | CHAR(10) | Y | | n_gl_account_acq_sk | G/L account acquisition |
| KANSW | CHAR(10) | Y | | unmapped | account for acquisition (old) |
| KMAFA | CHAR(10) | Y | | unmapped | account manual depreciation |
| KNAFA | CHAR(10) | Y | | unmapped | account ordinary depreciation |
| KSAFA | CHAR(10) | Y | | unmapped | account special depreciation |
| KBAFA | CHAR(10) | Y | | unmapped | account bonus depreciation |
| KAUFA | CHAR(10) | Y | | unmapped | account accumulated depreciation |
| KDEPR | CHAR(10) | Y | | unmapped | account depreciation (old) |
| TXT50 | CHAR(50) | Y | | n_asset_class_name | class description |
| SPRAS | CHAR(1) | Y | | unmapped | language |
| XLOEV | CHAR(1) | Y | | unmapped | deletion flag |
| ERDAT | DATS(8) | Y | | ts_created | creation date |
| ERNAM | CHAR(12) | Y | | unmapped | created by |
| AFAPL | CHAR(2) | Y | | unmapped | default depreciation area |
| KANSW2 | CHAR(10) | Y | | unmapped | account acquisition 2nd crcy |
| KAUFA2 | CHAR(10) | Y | | unmapped | account accum depr 2nd crcy |
| KDEPR_L | CHAR(10) | Y | | unmapped | long depr account |
| KAUFA_L | CHAR(10) | Y | | unmapped | long accum depr account |
| KANSW_L | CHAR(10) | Y | | unmapped | long acq account |
| AFASL | CHAR(2) | Y | | unmapped | default special depr area |

### ANLB
- grain: one row per asset / company code / depreciation area — depreciation terms (useful life, method)
- fsdm_anchor: fsdm_d_control (asset depreciation control) / fct_position attributes
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BUKRS | CHAR(4) | N | PK | n_company_code_sk | company code |
| ANLN1 | CHAR(12) | N | PK | n_asset_sk | main asset number |
| ANLN2 | CHAR(4) | N | PK | n_sub_asset_sk | sub-number |
| AFABG | CHAR(2) | N | PK | n_depr_area_sk | depreciation area |
| AFAPL | CHAR(2) | Y | | unmapped | depreciation key |
| NDJAR | NUMC(4) | Y | | n_useful_life_years | useful life in years |
| NDPER | NUMC(3) | Y | | n_useful_life_periods | useful life in periods |
| AFASZ | CHAR(1) | Y | | unmapped | depreciation start flag |
| GDLGRP | CHAR(4) | Y | | unmapped | group asset |
| XANLG | CHAR(1) | Y | | unmapped | group asset flag |
| deavr | CHAR(2) | Y | | unmapped | depreciation method |
| AFAML | CHAR(2) | Y | | unmapped | depreciation method alt |
| AFABG_L | CHAR(2) | Y | | unmapped | long depr area |
| ERDAT | DATS(8) | Y | | ts_created | creation date |
| ERNAM | CHAR(12) | Y | | unmapped | created by |
| AENAM | CHAR(12) | Y | | unmapped | changed by |
| AEDAT | DATS(8) | Y | | unmapped | change date |
| XLOEV | CHAR(1) | Y | | unmapped | deletion flag |
| LIFNR | CHAR(10) | Y | | n_vendor_sk | lessor |
| LEAFI | CHAR(1) | Y | | unmapped | leasing flag |
| AFBDT | DATS(8) | Y | | unmapped | depreciation start date |
| ZUGDT | DATS(8) | Y | | unmapped | retirement date |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### ANLCV
- grain: one row per asset / company code / fiscal year / depreciation area — annual values in group/object currency (parallel valuation)
- fsdm_anchor: fct_position (asset valuation in group currency)
| column | type | null | key | fsdm mapping | note |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

## Module: FI-BL (Bank Ledger / Bank Accounting)
### BNKA
- grain: one row per bank country / bank key (bank master)
- fsdm_anchor: dim_org_unit (bank dimension)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BANKS | CHAR(3) | N | PK | n_bank_country_sk | bank country key |
| BANKL | CHAR(15) | N | PK | n_bank_key_sk | bank key |
| ERDAT | DATS(8) | Y | | ts_created | creation date |
| ERNAM | CHAR(12) | Y | | unmapped | created by |
| BANKA | CHAR(60) | Y | | n_bank_name | bank name |
| PROVZ | CHAR(2) | Y | | unmapped | province/state |
| STRAS | CHAR(60) | Y | | n_street | street |
| ORT01 | CHAR(35) | Y | | n_city | city |
| PSTLZ | CHAR(10) | Y | | unmapped | postal code |
| LAND1 | CHAR(3) | Y | | n_country_sk | country |
| TELNO | CHAR(30) | Y | | unmapped | telephone |
| ADRNR | CHAR(10) | Y | | n_address_sk | address number |
| SPRAS | CHAR(1) | Y | | unmapped | language |
| X versa | CHAR(1) | Y | | unmapped | version flag |
| BNKLZ | CHAR(15) | Y | | unmapped | bank clearing code |
| SWIFT | CHAR(11) | Y | | unmapped | SWIFT/BIC |
| BANKN | CHAR(18) | Y | | n_bank_account | bank's own account |
| IBAN | CHAR(34) | Y | | n_iban | IBAN |
| XLOEV | CHAR(1) | Y | | unmapped | deletion flag |
| PSKTO | CHAR(10) | Y | | unmapped | account for cash discount |
| ZWELS | CHAR(15) | Y | | unmapped | payment methods |
| XPORE | CHAR(1) | Y | | unmapped | one-time flag |
| KUNNR | CHAR(10) | Y | | unmapped | customer number of bank |
| LIFNR | CHAR(10) | Y | | unmapped | vendor number of bank |
| DTAWS | CHAR(2) | Y | | unmapped | withholding tax type |
| WITHT | CHAR(2) | Y | | unmapped | withholding tax code |
| QSSKZ | CHAR(1) | Y | | unmapped | WHT indicator |
| QLAND | CHAR(3) | Y | | unmapped | WHT country |
| BANKK | CHAR(4) | Y | | unmapped | bank group |
| PSZTO | CHAR(10) | Y | | unmapped | post office bank code |
| PSZZH | CHAR(10) | Y | | unmapped | PO bank account |
| XEZER | CHAR(1) | Y | | unmapped | certificate flag |
| ADRND | CHAR(10) | Y | | unmapped | address number long |
| BANKL_L | CHAR(15) | Y | | unmapped | long bank key |

### BNKF
- grain: one row per house bank account (bank from) — house bank / account assignment, "from" side
- fsdm_anchor: fsi_d_contract (bank account master feed)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BUKRS | CHAR(4) | N | PK | n_company_code_sk | company code |
| HBKID | CHAR(3) | N | PK | n_house_bank_sk | house bank ID |
| HKTID | CHAR(5) | N | PK | n_bank_account_sk | bank account ID |
| BANKS | CHAR(3) | Y | FK(BNKA) | n_bank_country_sk | bank country |
| BANKL | CHAR(15) | Y | FK(BNKA) | n_bank_key_sk | bank key |
| BANKN | CHAR(18) | Y | | n_bank_account | bank account number |
| IBAN | CHAR(34) | Y | | n_iban | IBAN |
| SWIFT | CHAR(11) | Y | | unmapped | SWIFT |
| KOCHK | CHAR(2) | Y | | unmapped | check digit |
| WAERS | CUKY C(5) | Y | | n_crcy_sk | account currency |
| XEZER | CHAR(1) | Y | | unmapped | certificate flag |
| DATLZ | DATS(8) | Y | | unmapped | valid-from |
| DATBI | DATS(8) | Y | | unmapped | valid-to |
| BKREF | CHAR(30) | Y | | unmapped | bank reference |
| XLOEV | CHAR(1) | Y | | unmapped | deletion flag |
| ERDAT | DATS(8) | Y | | ts_created | creation date |
| ERNAM | CHAR(12) | Y | | unmapped | created by |
| ZINDT | DATS(8) | Y | | unmapped | change date |
| ZAVNE | CHAR(10) | Y | | unmapped | changed by |
| HBKID_L | CHAR(3) | Y | | unmapped | long house bank |
| HKTID_L | CHAR(5) | Y | | unmapped | long account ID |
| BANKS_L | CHAR(3) | Y | | unmapped | long bank country |
| BANKL_L | CHAR(15) | Y | | unmapped | long bank key |
| BANKN_L | CHAR(18) | Y | | unmapped | long account number |
| XEZER_L | CHAR(1) | Y | | unmapped | long certificate flag |
| KONT1 | CHAR(10) | Y | | unmapped | G/L account bank (old) |
| XKONT | CHAR(1) | Y | | unmapped | flag: G/L account maintained |
| UZAWE | NUMC(2) | Y | | unmapped | payment method supplement |
| ZWELS | CHAR(15) | Y | | unmapped | payment methods |
| HBKID2 | CHAR(3) | Y | | unmapped | house bank 2 |
| HKTID2 | CHAR(5) | Y | | unmapped | account ID 2 |

### BNKT
- grain: one row per house bank account (bank to) — target account side of house bank (equivalent of BNKTO)
- fsdm_anchor: fsi_d_contract (bank account master feed)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BUKRS | CHAR(4) | N | PK | n_company_code_sk | company code |
| HBKID | CHAR(3) | N | PK | n_house_bank_sk | house bank ID |
| HKTID | CHAR(5) | N | PK | n_bank_account_sk | bank account ID |
| BANKS | CHAR(3) | Y | FK(BNKA) | n_bank_country_sk | bank country |
| BANKL | CHAR(15) | Y | FK(BNKA) | n_bank_key_sk | bank key |
| BANKN | CHAR(18) | Y | | n_bank_account | bank account number |
| IBAN | CHAR(34) | Y | | n_iban | IBAN |
| SWIFT | CHAR(11) | Y | | unmapped | SWIFT |
| KOCHK | CHAR(2) | Y | | unmapped | check digit |
| WAERS | CUKY C(5) | Y | | n_crcy_sk | account currency |
| XEZER | CHAR(1) | Y | | unmapped | certificate flag |
| DATLZ | DATS(8) | Y | | unmapped | valid-from |
| DATBI | DATS(8) | Y | | unmapped | valid-to |
| BKREF | CHAR(30) | Y | | unmapped | bank reference |
| XLOEV | CHAR(1) | Y | | unmapped | deletion flag |
| ERDAT | DATS(8) | Y | | ts_created | creation date |
| ERNAM | CHAR(12) | Y | | unmapped | created by |
| ZINDT | DATS(8) | Y | | unmapped | change date |
| ZAVNE | CHAR(10) | Y | | unmapped | changed by |
| HBKID_L | CHAR(3) | Y | | unmapped | long house bank |
| HKTID_L | CHAR(5) | Y | | unmapped | long account ID |
| KONT1 | CHAR(10) | Y | | unmapped | G/L account bank (old) |
| XKONT | CHAR(1) | Y | | unmapped | flag: G/L account maintained |
| UZAWE | NUMC(2) | Y | | unmapped | payment method supplement |
| ZWELS | CHAR(15) | Y | | unmapped | payment methods |

### FEBEP
- grain: one row per bank statement line item (electronic bank statement)
- fsdm_anchor: fct_journal (bank statement postings feed) / fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BUKRS | CHAR(4) | N | PK | n_company_code_sk | company code |
| HBKID | CHAR(3) | N | PK | n_house_bank_sk | house bank |
| HKTID | CHAR(5) | N | PK | n_bank_account_sk | bank account |
| STMTNR | NUMC(3) | N | PK | n_statement_no | statement number |
| ESNUM | NUMC(3) | N | PK | n_stmt_line_no | statement line item |
| BUZID | CHAR(1) | Y | | unmapped | line item ID within statement |
| BLDAT | DATS(8) | Y | | d_doc_date | document date |
| VALUT | DATS(8) | Y | | d_value_date | value date |
| Z прих | CURR(13,2) | Y | | n_amount_doc_ccy | amount (signed: credit/debit) |
| WRBTR | CURR(13,2) | Y | | n_amount | amount in doc crcy (abs) |
| SHKZG | CHAR(1) | Y | | n_dr_cr_flag | debit/credit |
| WAERS | CUKY C(5) | Y | | n_doc_crcy_sk | currency |
| KONT1 | CHAR(10) | Y | | n_gl_account_sk | G/L account (bank) |
| HKONT | CHAR(10) | Y | FK(SKB1) | n_gl_account_sk | G/L account to be posted |
| XNOPL | CHAR(1) | Y | | unmapped | flag: not posted |
| XESWD | CHAR(1) | Y | | unmapped | flag: statement line from ES |
| XAKTI | CHAR(1) | Y | | unmapped | flag: active line item |
| BKTXT | CHAR(50) | Y | | n_stmt_text | statement line text |
| KUNNR | CHAR(10) | Y | FK(KNA1) | n_customer_sk | customer |
| LIFNR | CHAR(10) | Y | FK(LFA1) | n_vendor_sk | vendor |
| BELNR | CHAR(10) | Y | | n_doc_no | accounting document (if posted) |
| GJAHR | NUMC(4) | Y | | n_fisc_year | fiscal year |
| BUZEI | NUMC(3) | Y | | n_doc_line | line item |
| ZUONR | CHAR(18) | Y | | n_assignment | assignment |
| XREF1 | CHAR(12) | Y | | unmapped | reference key 1 |
| XREF2 | CHAR(12) | Y | | unmapped | reference key 2 |
| XREF3 | CHAR(20) | Y | | unmapped | reference key 3 |
| HBKID2 | CHAR(3) | Y | | unmapped | house bank 2 |
| HKTID2 | CHAR(5) | Y | | unmapped | account ID 2 |
| UMSKS | CURR(13,2) | Y | | unmapped | special G/L amount |
| UMSKZ | CHAR(2) | Y | | unmapped | special G/L tax code |
| MWSKZ | CHAR(2) | Y | | n_tax_code_sk | tax code |
| WMWST | CURR(13,2) | Y | | n_tax_amount_doc_ccy | tax amount |
| GSBER | CHAR(4) | Y | | n_bus_area_sk | business area |
| PRCTR | CHAR(10) | Y | | n_profit_center_sk | profit center |
| KOSTL | CHAR(10) | Y | | n_cost_center_sk | cost center |
| SEGMENT | CHAR(10) | Y | | n_segment_sk | segment |
| PSWSL | CHAR(10) | Y | | unmapped | object currency key |
| PSWBT | CURR(13,2) | Y | | unmapped | object currency amount |
| XAUGB | CHAR(1) | Y | | unmapped | clearing flag |
| AUGDT | DATS(8) | Y | | d_clearing_date | clearing date |
| AUGBL | CHAR(10) | Y | | n_clearing_doc | clearing document |
| DTWS1 | CHAR(2) | Y | | unmapped | payment method |
| DTWS2 | CHAR(2) | Y | | unmapped | payment method 2 |
| DTWS3 | CHAR(2) | Y | | unmapped | payment method 3 |
| DTWS4 | CHAR(2) | Y | | unmapped | payment method 4 |
| BANL1 | CHAR(18) | Y | | unmapped | bank account of business partner |
| IBAN1 | CHAR(34) | Y | | unmapped | IBAN of business partner |
| KOCH1 | CHAR(2) | Y | | unmapped | check digit partner |
| BANKS1 | CHAR(3) | Y | | unmapped | bank country partner |
| BANKL1 | CHAR(15) | Y | | unmapped | bank key partner |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### FEBRE
- grain: one row per bank statement line item with additional clearing/return info (return debits, supplementary data)
- fsdm_anchor: fct_event (bank return / clearing events)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BUKRS | CHAR(4) | N | PK | n_company_code_sk | company code |
| HBKID | CHAR(3) | N | PK | n_house_bank_sk | house bank |
| HKTID | CHAR(5) | N | PK | n_bank_account_sk | bank account |
| STMTNR | NUMC(3) | N | PK | n_statement_no | statement number |
| ESNUM | NUMC(3) | N | PK | n_stmt_line_no | statement line item |
| BUZID | CHAR(1) | Y | | unmapped | line item ID |
| BLDAT | DATS(8) | Y | | d_doc_date | document date |
| VALUT | DATS(8) | Y | | d_value_date | value date |
| WRBTR | CURR(13,2) | Y | | n_amount_doc_ccy | amount |
| SHKZG | CHAR(1) | Y | | n_dr_cr_flag | debit/credit |
| WAERS | CUKY C(5) | Y | | n_doc_crcy_sk | currency |
| BKTXT | CHAR(50) | Y | | n_stmt_text | text |
| KUNNR | CHAR(10) | Y | | n_customer_sk | customer |
| LIFNR | CHAR(10) | Y | | n_vendor_sk | vendor |
| BELNR | CHAR(10) | Y | | n_doc_no | document number |
| GJAHR | NUMC(4) | Y | | n_fisc_year | fiscal year |
| BUZEI | NUMC(3) | Y | | n_doc_line | line item |
| XREF1 | CHAR(12) | Y | | unmapped | reference key 1 |
| XREF2 | CHAR(12) | Y | | unmapped | reference key 2 |
| XREF3 | CHAR(20) | Y | | unmapped | reference key 3 |
| ZUONR | CHAR(18) | Y | | n_assignment | assignment |
| RUCKZ | CHAR(1) | Y | | unmapped | return indicator |
| GRUND | CHAR(2) | Y | | n_return_reason_sk | return reason code |
| Xaugb | CHAR(1) | Y | | unmapped | clearing flag |
| AUGBL | CHAR(10) | Y | | n_clearing_doc | clearing document |
| AUGDT | DATS(8) | Y | | d_clearing_date | clearing date |
| BANL1 | CHAR(18) | Y | | unmapped | partner bank account |
| IBAN1 | CHAR(34) | Y | | unmapped | partner IBAN |
| BANKL1 | CHAR(15) | Y | | unmapped | partner bank key |
| BANKS1 | CHAR(3) | Y | | unmapped | partner bank country |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

## Module: CO (Management Accounting)
### COEP
- grain: one row per CO posting line item (primary + secondary cost postings, universal CO line)
- fsdm_anchor: fct_journal (CO postings) / fct_position (CO cost positions)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| KOKRS | CHAR(4) | N | PK | n_controlling_area_sk | controlling area |
| BELNR | CHAR(10) | N | PK | n_doc_no | CO document number |
| GJAHR | NUMC(4) | N | PK | n_fisc_year | fiscal year |
| BUZEI | NUMC(3) | N | PK | n_doc_line | line item |
| VERSN | NUMC(3) | N | PK | n_version_sk | version |
| WRTTP | CHAR(2) | N | | n_line_type_sk | line item category (04 actual, etc.) |
| OBJNR | CHAR(22) | N | | n_object_sk | object number |
| KSTAR | CHAR(10) | N | FK(CSKS) | n_cost_element_sk | cost element |
| Kostl | CHAR(10) | Y | | n_cost_center_sk | cost center |
| PRZNR | NUMC(6) | Y | | unmapped | process number |
| AUFNR | CHAR(12) | Y | FK(COBK) | n_order_sk | order |
| PSPNR | NUMC(8) | Y | | n_wbs_internal_sk | WBS element |
| PROJK | CHAR(24) | Y | | n_project_sk | project |
| LIFNR | CHAR(10) | Y | | n_vendor_sk | vendor |
| KUNNR | CHAR(10) | Y | | n_customer_sk | customer |
| MATNR | CHAR(18) | Y | FK(MARA) | n_material_sk | material |
| WERKS | CHAR(4) | Y | | n_plant_sk | plant |
| GSBER | CHAR(4) | Y | | n_bus_area_sk | business area |
| SEGMENT | CHAR(10) | Y | | n_segment_sk | segment |
| BEWAR | CHAR(3) | Y | | n_txn_type_sk | transaction type |
| BKONT | CHAR(10) | Y | | n_gl_account_sk | G/L account (secondary) |
| MENGE | QUAN(13,3) | Y | | n_quantity | quantity |
| MEINS | UNIT C(3) | Y | | n_uom_sk | unit |
| WTG001 | CURR(15,2) | Y | | n_amount_01 | amount in currency 1 (controlling area crcy) |
| WTG002 | CURR(15,2) | Y | | n_amount_02 | amount currency 2 |
| WTG003 | CURR(15,2) | Y | | n_amount_03 | amount currency 3 |
| WTG004 | CURR(15,2) | Y | | n_amount_04 | amount currency 4 |
| WTG005 | CURR(15,2) | Y | | n_amount_05 | amount currency 5 |
| WTG006 | CURR(15,2) | Y | | n_amount_06 | amount currency 6 |
| WTG007 | CURR(15,2) | Y | | n_amount_07 | amount currency 7 |
| WTG008 | CURR(15,2) | Y | | n_amount_08 | amount currency 8 |
| WTG009 | CURR(15,2) | Y | | n_amount_09 | amount currency 9 |
| WTG010 | CURR(15,2) | Y | | n_amount_10 | amount currency 10 |
| WTG011 | CURR(15,2) | Y | | n_amount_11 | amount currency 11 |
| WTG012 | CURR(15,2) | Y | | n_amount_12 | amount currency 12 |
| WTG013 | CURR(15,2) | Y | | n_amount_13 | amount currency 13 |
| WTG014 | CURR(15,2) | Y | | n_amount_14 | amount currency 14 |
| WTG015 | CURR(15,2) | Y | | n_amount_15 | amount currency 15 |
| WTG016 | CURR(15,2) | Y | | n_amount_16 | amount currency 16 |
| MGVRG | QUAN(13,3) | Y | | unmapped | quantity in alternate UoM |
| MGVWD | UNIT C(3) | Y | | unmapped | alternate unit |
| HRKFT | CHAR(8) | Y | | unmapped | origin group |
| PARGB | CHAR(4) | Y | | unmapped | partner business area |
| PERNR | NUMC(8) | Y | | n_employee_sk | personnel number |
| SGTXT | CHAR(20) | Y | | n_line_text | segment text |
| REFBT | CHAR(10) | Y | | unmapped | reference business transaction |
| XREF1 | CHAR(12) | Y | | unmapped | reference key 1 |
| XREF2 | CHAR(12) | Y | | unmapped | reference key 2 |
| XREF3 | CHAR(20) | Y | | unmapped | reference key 3 |
| BLDAT | DATS(8) | Y | | d_doc_date | document date |
| BUDAT | DATS(8) | Y | | d_posting_date | posting date |
| CPUDT | DATS(8) | Y | | unmapped | posting date CO |
| CPUTM | TIMS(6) | Y | | unmapped | posting time CO |
| USNAM | CHAR(12) | Y | | n_user_sk | user |
| ERDAT | DATS(8) | Y | | ts_created | creation date |
| ERNAM | CHAR(12) | Y | | unmapped | created by |
| AENAM | CHAR(12) | Y | | unmapped | changed by |
| AEDAT | DATS(8) | Y | | unmapped | change date |
| XBLNR | CHAR(16) | Y | | n_ref_doc_no | reference document |
| STBLG | CHAR(10) | Y | | n_reversal_doc | reversal document |
| XSTOV | CHAR(1) | Y | | unmapped | reversal flag |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### COBK
- grain: one row per CO document header
- fsdm_anchor: fct_journal (CO header attributes)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| KOKRS | CHAR(4) | N | PK | n_controlling_area_sk | controlling area |
| BELNR | CHAR(10) | N | PK | n_doc_no | CO document number |
| GJAHR | NUMC(4) | N | PK | n_fisc_year | fiscal year |
| BUDAT | DATS(8) | Y | | d_posting_date | posting date |
| BLDAT | DATS(8) | Y | | d_doc_date | document date |
| BSTAT | CHAR(1) | Y | | n_doc_status_sk | status |
| STGRD | CHAR(1) | Y | | unmapped | reversal reason |
| XSTOV | CHAR(1) | Y | | unmapped | reversal flag |
| STBLG | CHAR(10) | Y | | n_reversal_doc | reversal document |
| STJAH | NUMC(4) | Y | | unmapped | reversal year |
| TCURR | CUKY C(5) | Y | | n_doc_crcy_sk | currency |
| TWAER | CUKY C(5) | Y | | unmapped | alt currency |
| KTEXT | CHAR(40) | Y | | n_doc_header_text | header text |
| VERAK | CHAR(12) | Y | | unmapped | responsible user |
| USNAM | CHAR(12) | Y | | n_user_sk | user |
| ERDAT | DATS(8) | Y | | ts_created | creation date |
| ERNAM | CHAR(12) | Y | | unmapped | created by |
| AENAM | CHAR(12) | Y | | unmapped | changed by |
| AEDAT | DATS(8) | Y | | unmapped | change date |
| OBJNR | CHAR(22) | Y | | n_object_sk | object number |
| XREF1 | CHAR(12) | Y | | unmapped | reference key 1 |
| XREF2 | CHAR(12) | Y | | unmapped | reference key 2 |
| XREF3 | CHAR(20) | Y | | unmapped | reference key 3 |
| BLART | CHAR(2) | Y | | n_doc_type_sk | document type |
| AWORG | CHAR(10) | Y | | n_source_sys_sk | origin |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### COSP
- grain: one row per cost element / controlling area / period / version — primary cost totals (plan/actual)
- fsdm_anchor: fct_gl_balance (CO cost-element balances)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| KOKRS | CHAR(4) | N | PK | n_controlling_area_sk | controlling area |
| VERSN | NUMC(3) | N | PK | n_version_sk | version (0 actual) |
| GJAHR | NUMC(4) | N | PK | n_fisc_year | fiscal year |
| PERIO | NUMC(3) | N | PK | n_fisc_period | period (001-016) |
| KSTAR | CHAR(10) | N | PK | n_cost_element_sk | primary cost element |
| WRTTP | CHAR(2) | N | PK | n_line_type_sk | line item category (04 actual) |
| BEKNZ | CHAR(1) | Y | | unmapped | debit/credit indicator |
| OBJNR | CHAR(22) | Y | | n_object_sk | object number |
| WTG001 | CURR(15,2) | Y | | n_amount_01 | amount currency 1 |
| WTG002 | CURR(15,2) | Y | | n_amount_02 | amount currency 2 |
| WTG003 | CURR(15,2) | Y | | n_amount_03 | amount currency 3 |
| WTG004 | CURR(15,2) | Y | | n_amount_04 | amount currency 4 |
| WTG005 | CURR(15,2) | Y | | n_amount_05 | amount currency 5 |
| WTG006 | CURR(15,2) | Y | | n_amount_06 | amount currency 6 |
| WTG007 | CURR(15,2) | Y | | n_amount_07 | amount currency 7 |
| WTG008 | CURR(15,2) | Y | | n_amount_08 | amount currency 8 |
| WTG009 | CURR(15,2) | Y | | n_amount_09 | amount currency 9 |
| WTG010 | CURR(15,2) | Y | | n_amount_10 | amount currency 10 |
| WTG011 | CURR(15,2) | Y | | n_amount_11 | amount currency 11 |
| WTG012 | CURR(15,2) | Y | | n_amount_12 | amount currency 12 |
| WTG013 | CURR(15,2) | Y | | n_amount_13 | amount currency 13 |
| WTG014 | CURR(15,2) | Y | | n_amount_14 | amount currency 14 |
| WTG015 | CURR(15,2) | Y | | n_amount_15 | amount currency 15 |
| WTG016 | CURR(15,2) | Y | | n_amount_16 | amount currency 16 |
| MG001 | QUAN(13,3) | Y | | n_quantity_01 | quantity currency 1 |
| MG002 | QUAN(13,3) | Y | | unmapped | quantity currency 2 |
| MG003 | QUAN(13,3) | Y | | unmapped | quantity currency 3 |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### COSS
- grain: one row per secondary cost element / controlling area / period / version — secondary cost totals
- fsdm_anchor: fct_gl_balance (secondary cost / assessment balances)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| KOKRS | CHAR(4) | N | PK | n_controlling_area_sk | controlling area |
| VERSN | NUMC(3) | N | PK | n_version_sk | version |
| GJAHR | NUMC(4) | N | PK | n_fisc_year | fiscal year |
| PERIO | NUMC(3) | N | PK | n_fisc_period | period |
| KSTAR | CHAR(10) | N | PK | n_cost_element_sk | secondary cost element |
| WRTTP | CHAR(2) | N | PK | n_line_type_sk | line item category |
| BEKNZ | CHAR(1) | Y | | unmapped | debit/credit indicator |
| OBJNR | CHAR(22) | Y | | n_object_sk | object number |
| WTG001..WTG016 | CURR(15,2) | Y | | n_amount_01..n_amount_16 | amount currencies 1-16 (16 fields) |
| MG001..MG003 | QUAN(13,3) | Y | | n_quantity_01..03 | quantity currencies 1-3 |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### COBRA
- grain: one row per settlement rule / controlling area — CO settlement rules (assessment/distribution receivers)
- fsdm_anchor: fsdm_d_control (settlement control) / fct_event (settlement events)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| KOKRS | CHAR(4) | N | PK | n_controlling_area_sk | controlling area |
| BELNR | CHAR(10) | N | PK | n_doc_no | settlement document |
| GJAHR | NUMC(4) | N | PK | n_fisc_year | fiscal year |
| AUFNR | CHAR(12) | Y | | n_order_sk | order |
| PSPNR | NUMC(8) | Y | | n_wbs_internal_sk | WBS element |
| KSTAR | CHAR(10) | Y | | n_cost_element_sk | cost element |
| KOSTL | CHAR(10) | Y | | n_cost_center_sk | receiver cost center |
| PRZNR | NUMC(6) | Y | | unmapped | receiver process |
| SEGMENT | CHAR(10) | Y | | n_segment_sk | receiver segment |
| PARGB | CHAR(4) | Y | | unmapped | partner business area |
| WTG001..WTG016 | CURR(15,2) | Y | | n_amount_01..n_amount_16 | settled amounts currencies 1-16 |
| PROZS | DEC(5,2) | Y | | unmapped | settlement percentage |
| AUGBL | CHAR(10) | Y | | n_clearing_doc | clearing document |
| STBLG | CHAR(10) | Y | | n_reversal_doc | reversal document |
| XSTOV | CHAR(1) | Y | | unmapped | reversal flag |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### CSKS
- grain: one row per controlling area / cost center (validity-dated) — cost center master
- fsdm_anchor: dim_org_unit (cost center dimension)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| KOKRS | CHAR(4) | N | PK | n_controlling_area_sk | controlling area |
| KOSTL | CHAR(10) | N | PK | n_cost_center_sk | cost center |
| DATBI | DATS(8) | N | PK | d_valid_to | validity end |
| DATAB | DATS(8) | N | | d_valid_from | validity start |
| KTEXT | CHAR(20) | Y | | n_org_name | short text |
| LTEXT | CHAR(40) | Y | | n_org_desc | long text |
| VERAK | CHAR(12) | Y | | unmapped | responsible person |
| VERAK_USER | CHAR(12) | Y | | unmapped | responsible user |
| KOSTL_L | CHAR(10) | Y | | unmapped | long cost center |
| Spart | CHAR(2) | Y | | unmapped | functional area (old) |
| FUNC_AREA | CHAR(16) | Y | | n_func_area_sk | functional area |
| KOSAR | CHAR(1) | Y | | unmapped | cost center type |
| PRCTR | CHAR(10) | Y | | n_profit_center_sk | profit center |
| GSBER | CHAR(4) | Y | | n_bus_area_sk | business area |
| WERKS | CHAR(4) | Y | | n_plant_sk | plant |
| ABTEI | CHAR(12) | Y | | unmapped | department |
| STAKY | CHAR(1) | Y | | unmapped | status key |
| XLOEV | CHAR(1) | Y | | unmapped | deletion flag |
| ERDAT | DATS(8) | Y | | ts_created | creation date |
| ERNAM | CHAR(12) | Y | | unmapped | created by |
| AENAM | CHAR(12) | Y | | unmapped | changed by |
| AEDAT | DATS(8) | Y | | unmapped | change date |
| BUKRS | CHAR(4) | Y | | n_company_code_sk | company code |
| SEGMENT | CHAR(10) | Y | | n_segment_sk | segment |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### CSKT
- grain: one row per controlling area / cost center / language — cost center text
- fsdm_anchor: dim_org_unit (cost center text feed)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| KOKRS | CHAR(4) | N | PK | n_controlling_area_sk | controlling area |
| KOSTL | CHAR(10) | N | PK | n_cost_center_sk | cost center |
| SPRAS | CHAR(1) | N | PK | n_language_sk | language key |
| DATBI | DATS(8) | N | PK | d_valid_to | validity end |
| KTEXT | CHAR(20) | Y | | n_org_name | short text |
| LTEXT | CHAR(40) | Y | | n_org_desc | long text |
| MCTXT | CHAR(20) | Y | | unmapped | medium text |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

## Module: SD (Sales & Distribution — billing)
### VBRK
- grain: one row per billing document header (invoice, credit memo, etc.)
- fsdm_anchor: fct_journal (SD revenue postings via ACDOCA) / fct_event (billing events)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| VBELN | CHAR(10) | N | PK | n_billing_doc_sk | billing document number |
| FKART | CHAR(4) | N | | n_billing_type_sk | billing type |
| FKDAT | DATS(8) | N | | d_billing_date | billing date |
| BELNR | CHAR(10) | Y | | n_doc_no | accounting document (FI) |
| GJAHR | NUMC(4) | Y | | n_fisc_year | fiscal year of FI doc |
| KUNNR | CHAR(10) | Y | FK(KNA1) | n_customer_sk | payer/sold-to |
| KUNAG | CHAR(10) | Y | FK(KNA1) | n_sold_to_sk | sold-to party |
| KUNRG | CHAR(10) | Y | FK(KNA1) | n_payer_sk | payer |
| VBTYP | CHAR(1) | Y | | unmapped | SD document category |
| VBTYP_L | CHAR(1) | Y | | unmapped | long category |
| RFBSK | CHAR(1) | Y | | unmapped | posting status in FI |
| RFGSK | CHAR(1) | Y | | unmapped | status in accounting |
| STBLG | CHAR(10) | Y | | n_reversal_doc | reversal document |
| STJAH | NUMC(4) | Y | | unmapped | reversal year |
| XBLNR | CHAR(16) | Y | | n_ref_doc_no | reference document |
| WAERK | CUKY C(5) | Y | | n_doc_crcy_sk | document currency |
| VKORG | CHAR(4) | Y | | n_sales_org_sk | sales organization |
| VTWEG | CHAR(2) | Y | | n_distribution_channel_sk | distribution channel |
| SPART | CHAR(2) | Y | | n_division_sk | division |
| GSBER | CHAR(4) | Y | | n_bus_area_sk | business area |
| NETWR | CURR(13,2) | Y | | n_net_amount_doc_ccy | net value of billing doc |
| BRTWR | CURR(13,2) | Y | | n_gross_amount_doc_ccy | gross value |
| FKIMG | QUAN(13,3) | Y | | n_billed_qty | billed quantity |
| VRKME | UNIT C(3) | Y | | n_sales_unit_sk | sales unit |
| FKTYP | CHAR(1) | Y | | unmapped | billing category |
| FKDIV | CHAR(2) | Y | | unmapped | application area |
| ABRVW | CHAR(3) | Y | | unmapped | proposal procedure |
| XREF1 | CHAR(12) | Y | | unmapped | reference key 1 |
| XREF2 | CHAR(12) | Y | | unmapped | reference key 2 |
| XREF3 | CHAR(20) | Y | | unmapped | reference key 3 |
| ERDAT | DATS(8) | Y | | ts_created | creation date |
| ERNAM | CHAR(12) | Y | | n_user_sk | created by |
| AEDAT | DATS(8) | Y | | unmapped | change date |
| AENAM | CHAR(12) | Y | | unmapped | changed by |
| ROUTE | CHAR(6) | Y | | unmapped | route |
| INCO1 | CHAR(3) | Y | | unmapped | incoterms 1 |
| INCO2 | CHAR(28) | Y | | unmapped | incoterms 2 |
| ZTERM | CHAR(2) | Y | | n_payment_terms_sk | payment terms |
| MWSKZ | CHAR(2) | Y | | n_tax_code_sk | tax code header |
| KTGRD | CHAR(2) | Y | | unmapped | account assignment group |
| KALSM | CHAR(6) | Y | | unmapped | pricing procedure |
| LIFNR | CHAR(10) | Y | FK(LFA1) | n_vendor_sk | vendor (billing) |
| BSTNK | CHAR(20) | Y | | unmapped | customer purchase order |
| BSTDK | DATS(8) | Y | | d_po_date | PO date |
| ABDNR | CHAR(10) | Y | | unmapped | delivery-related billing ref |
| FKNUM | CHAR(10) | Y | | unmapped | billing document number (external) |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### VBRP
- grain: one row per billing document item
- fsdm_anchor: fct_journal (revenue line detail) / fct_position (receivables positions)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| VBELN | CHAR(10) | N | PK | n_billing_doc_sk | billing document |
| POSNR | CHAR(6) | N | PK | n_billing_item_sk | item number |
| FKIMG | QUAN(13,3) | Y | | n_billed_qty | billed quantity |
| VRKME | UNIT C(3) | Y | | n_sales_unit_sk | sales unit |
| BEROT | CHAR(1) | Y | | unmapped | billing item category |
| MATNR | CHAR(18) | Y | FK(MARA) | n_material_sk | material |
| ARKTX | CHAR(40) | Y | | n_item_text | material description |
| NETWR | CURR(13,2) | Y | | n_net_amount_doc_ccy | net value item |
| BRTWR | CURR(13,2) | Y | | n_gross_amount_doc_ccy | gross value item |
| VGPRE | CURR(13,2) | Y | | unmapped | base price |
| VGMEN | QUAN(13,3) | Y | | unmapped | base quantity |
| WAERK | CUKY C(5) | Y | | n_doc_crcy_sk | document currency |
| AUBEL | CHAR(10) | Y | | n_sales_order_sk | sales order |
| AUPOS | CHAR(6) | Y | | n_sales_order_item | sales order item |
| VGBEL | CHAR(10) | Y | | n_delivery_sk | delivery document |
| VGPOS | CHAR(6) | Y | | n_delivery_item | delivery item |
| KWMENG | QUAN(13,3) | Y | | n_order_qty | order quantity |
| KUNNR | CHAR(10) | Y | | n_customer_sk | customer |
| WERKS | CHAR(4) | Y | | n_plant_sk | delivering plant |
| LAGER | CHAR(3) | Y | | unmapped | storage location |
| VSTEL | CHAR(2) | Y | | unmapped | shipping point |
| VTWEG | CHAR(2) | Y | | unmapped | distribution channel |
| SPART | CHAR(2) | Y | | unmapped | division |
| VKORG | CHAR(4) | Y | | unmapped | sales org |
| GSBER | CHAR(4) | Y | | unmapped | business area |
| PRCTR | CHAR(10) | Y | | n_profit_center_sk | profit center |
| KOKRS | CHAR(4) | Y | | n_controlling_area_sk | controlling area |
| KOSTL | CHAR(10) | Y | | n_cost_center_sk | cost center |
| KSTAR | CHAR(10) | Y | | unmapped | cost element |
| MWSKZ | CHAR(2) | Y | | n_tax_code_sk | tax code item |
| KTGRM | CHAR(2) | Y | | unmapped | material account assignment group |
| SPART_L | CHAR(2) | Y | | unmapped | long division |
| MATNR_L | CHAR(40) | Y | | unmapped | long material |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### VBFA
- grain: one row per document flow link (sales order → delivery → invoice → accounting)
- fsdm_anchor: fct_event (document flow events)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| VBTYP_N | CHAR(1) | N | PK | unmapped | document category of subsequent doc |
| VBTYP_V | CHAR(1) | N | PK | unmapped | document category of preceding doc |
| VBELN_V | CHAR(10) | N | PK | n_preceding_doc_sk | preceding document |
| POSNR_V | CHAR(6) | N | PK | n_preceding_item_sk | preceding item |
| VBELN_N | CHAR(10) | N | PK | n_subsequent_doc_sk | subsequent document |
| POSNR_N | CHAR(6) | N | PK | n_subsequent_item_sk | subsequent item |
| RFMNG | QUAN(13,3) | Y | | n_reference_qty | reference quantity |
| RFWRT | CURR(13,2) | Y | | n_reference_amount | reference value |
| WAERK | CUKY C(5) | Y | | n_doc_crcy_sk | currency |
| MEINS | UNIT C(3) | Y | | n_uom_sk | unit |
| RFMEN | QUAN(13,3) | Y | | unmapped | reference quantity (alt) |
| MATNR | CHAR(18) | Y | FK(MARA) | n_material_sk | material |
| BWART | CHAR(3) | Y | | n_movement_type_sk | movement type |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### LIKP
- grain: one row per delivery header
- fsdm_anchor: fct_event (delivery events) / fsi_d_contract (shipment contract feed)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| VBELN | CHAR(10) | N | PK | n_delivery_sk | delivery document number |
| LFART | CHAR(4) | N | | n_delivery_type_sk | delivery type |
| LFDAT | DATS(8) | Y | | d_delivery_date | delivery date |
| WADAT | DATS(8) | Y | | d_goods_issue_date | goods issue date |
| KUNNR | CHAR(10) | Y | FK(KNA1) | n_customer_sk | customer (ship-to) |
| KUNAG | CHAR(10) | Y | FK(KNA1) | n_sold_to_sk | sold-to |
| KUNRG | CHAR(10) | Y | FK(KNA1) | n_payer_sk | payer |
| LIFNR | CHAR(10) | Y | FK(LFA1) | n_vendor_sk | vendor (ship-to alt) |
| VKORG | CHAR(4) | Y | | n_sales_org_sk | sales org |
| VTWEG | CHAR(2) | Y | | n_distribution_channel_sk | distribution channel |
| SPART | CHAR(2) | Y | | n_division_sk | division |
| GSBER | CHAR(4) | Y | | n_bus_area_sk | business area |
| VSTEL | CHAR(2) | Y | | n_shipping_point_sk | shipping point |
| ROUTE | CHAR(6) | Y | | unmapped | route |
| INCO1 | CHAR(3) | Y | | unmapped | incoterms 1 |
| INCO2 | CHAR(28) | Y | | unmapped | incoterms 2 |
| BSTDK | DATS(8) | Y | | d_po_date | PO date |
| BSTNK | CHAR(20) | Y | | unmapped | customer PO number |
| WAERK | CUKY C(5) | Y | | n_doc_crcy_sk | currency |
| NETWR | CURR(13,2) | Y | | n_net_amount | net value |
| GEWEI | UNIT C(3) | Y | | unmapped | weight unit |
| GEWIT | QUAN(13,3) | Y | | unmapped | total weight |
| VOLUM | QUAN(13,3) | Y | | unmapped | total volume |
| VOLEH | UNIT C(3) | Y | | unmapped | volume unit |
| KZTLF | CHAR(1) | Y | | unmapped | partial delivery indicator |
| TRSPG | CHAR(1) | Y | | unmapped | transport group |
| LIFEX | CHAR(20) | Y | | unmapped | external delivery ID |
| ERDAT | DATS(8) | Y | | ts_created | creation date |
| ERNAM | CHAR(12) | Y | | n_user_sk | created by |
| AEDAT | DATS(8) | Y | | unmapped | change date |
| AENAM | CHAR(12) | Y | | unmapped | changed by |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### LIPS
- grain: one row per delivery item
- fsdm_anchor: fct_event (delivery line events) / fct_position (shipment positions)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| VBELN | CHAR(10) | N | PK | n_delivery_sk | delivery document |
| POSNR | CHAR(6) | N | PK | n_delivery_item_sk | item |
| MATNR | CHAR(18) | Y | FK(MARA) | n_material_sk | material |
| ARKTX | CHAR(40) | Y | | n_item_text | material description |
| LFIMG | QUAN(13,3) | Y | | n_delivered_qty | delivered quantity |
| VRKME | UNIT C(3) | Y | | n_sales_unit_sk | sales unit |
| VGBEL | CHAR(10) | Y | | n_sales_order_sk | reference sales order |
| VGPOS | CHAR(6) | Y | | n_sales_order_item | reference order item |
| AUBEL | CHAR(10) | Y | | n_sales_order_sk | sales order (alt) |
| AUPOS | CHAR(6) | Y | | n_sales_order_item | sales order item (alt) |
| WERKS | CHAR(4) | Y | | n_plant_sk | delivering plant |
| LGORT | CHAR(3) | Y | | n_storage_loc_sk | storage location |
| CHARG | CHAR(10) | Y | | n_batch_sk | batch |
| VGPRE | CURR(13,2) | Y | | unmapped | price |
| NETWR | CURR(13,2) | Y | | n_net_amount | net value item |
| WAERK | CUKY C(5) | Y | | n_doc_crcy_sk | currency |
| GEWEI | UNIT C(3) | Y | | unmapped | weight unit |
| GEWIT | QUAN(13,3) | Y | | unmapped | weight |
| VOLUM | QUAN(13,3) | Y | | unmapped | volume |
| VOLEH | UNIT C(3) | Y | | unmapped | volume unit |
| KZTLF | CHAR(1) | Y | | unmapped | partial delivery flag |
| BEROT | CHAR(1) | Y | | unmapped | item category |
| UEPOS | CHAR(6) | Y | | unmapped | over-delivery item |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### VBAP
- grain: one row per sales order item
- fsdm_anchor: fct_event (sales order events) / fsi_d_contract (sales contract positions)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| VBELN | CHAR(10) | N | PK | n_sales_order_sk | sales order document |
| POSNR | CHAR(6) | N | PK | n_sales_order_item_sk | item |
| MATNR | CHAR(18) | Y | FK(MARA) | n_material_sk | material |
| ARKTX | CHAR(40) | Y | | n_item_text | description |
| KWMENG | QUAN(13,3) | Y | | n_order_qty | order quantity |
| VRKME | UNIT C(3) | Y | | n_sales_unit_sk | sales unit |
| NETWR | CURR(13,2) | Y | | n_net_amount | net value item |
| BRTWR | CURR(13,2) | Y | | n_gross_amount | gross value item |
| WAERK | CUKY C(5) | Y | | n_doc_crcy_sk | currency |
| KUNNR | CHAR(10) | Y | FK(KNA1) | n_customer_sk | sold-to |
| VKORG | CHAR(4) | Y | | n_sales_org_sk | sales org |
| VTWEG | CHAR(2) | Y | | n_distribution_channel_sk | distribution channel |
| SPART | CHAR(2) | Y | | n_division_sk | division |
| WERKS | CHAR(4) | Y | | n_plant_sk | plant |
| LGORT | CHAR(3) | Y | | unmapped | storage location |
| VSTEL | CHAR(2) | Y | | unmapped | shipping point |
| ROUTE | CHAR(6) | Y | | unmapped | route |
| INCO1 | CHAR(3) | Y | | unmapped | incoterms 1 |
| INCO2 | CHAR(28) | Y | | unmapped | incoterms 2 |
| ZTERM | CHAR(2) | Y | | unmapped | payment terms |
| PRCTR | CHAR(10) | Y | | n_profit_center_sk | profit center |
| GSBER | CHAR(4) | Y | | n_bus_area_sk | business area |
| ABGRU | CHAR(2) | Y | | unmapped | rejection reason |
| NETPR | CURR(13,2) | Y | | unmapped | net price |
| KPEIN | QUAN(5,0) | Y | | unmapped | pricing unit |
| KMEIN | UNIT C(3) | Y | | unmapped | unit of pricing |
| ABSTA | CHAR(1) | Y | | unmapped | delivery status |
| KESTA | CHAR(1) | Y | | unmapped | billing status |
| LIFSP | CHAR(2) | Y | | unmapped | delivery block |
| FKTYP | CHAR(1) | Y | | unmapped | billing category |
| VGBEL | CHAR(10) | Y | | n_delivery_sk | delivery (ref) |
| VGPOS | CHAR(6) | Y | | n_delivery_item | delivery item (ref) |
| AUBEL | CHAR(10) | Y | | unmapped | billing doc (ref) |
| AUPOS | CHAR(6) | Y | | unmapped | billing item (ref) |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### VBUK
- grain: one row per sales document header (status at header level)
- fsdm_anchor: fct_event (document status events) / fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| VBELN | CHAR(10) | N | PK | n_sales_doc_sk | sales document |
| VBTYP | CHAR(1) | Y | | unmapped | document category |
| AUART | CHAR(4) | Y | | n_order_type_sk | order type |
| AUDAT | DATS(8) | Y | | d_doc_date | document date |
| KUNNR | CHAR(10) | Y | FK(KNA1) | n_customer_sk | customer |
| VKORG | CHAR(4) | Y | | n_sales_org_sk | sales org |
| VTWEG | CHAR(2) | Y | | n_distribution_channel_sk | distribution channel |
| SPART | CHAR(2) | Y | | n_division_sk | division |
| GSBER | CHAR(4) | Y | | n_bus_area_sk | business area |
| NETWR | CURR(13,2) | Y | | n_net_amount | total net value |
| WAERK | CUKY C(5) | Y | | n_doc_crcy_sk | currency |
| ABSTG | CHAR(1) | Y | | unmapped | overall delivery status |
| KESTA | CHAR(1) | Y | | unmapped | overall billing status |
| FISTL | CHAR(16) | Y | | unmapped | funds center |
| GEBER | CHAR(3) | Y | | unmapped | fund |
| FKSTK | CHAR(1) | Y | | unmapped | overall header status |
| LIFSK | CHAR(2) | Y | | unmapped | delivery block header |
| SPERR | CHAR(1) | Y | | unmapped | billing block header |
| BSTNK | CHAR(20) | Y | | unmapped | customer PO number |
| BSTDK | DATS(8) | Y | | d_po_date | PO date |
| INCO1 | CHAR(3) | Y | | unmapped | incoterms 1 |
| INCO2 | CHAR(28) | Y | | unmapped | incoterms 2 |
| ZTERM | CHAR(2) | Y | | n_payment_terms_sk | payment terms |
| ERDAT | DATS(8) | Y | | ts_created | creation date |
| ERNAM | CHAR(12) | Y | | n_user_sk | created by |
| AEDAT | DATS(8) | Y | | unmapped | change date |
| AENAM | CHAR(12) | Y | | unmapped | changed by |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

## Module: MM (Procurement)
### EKKO
- grain: one row per purchasing document header (PO)
- fsdm_anchor: fsi_d_contract (purchase contract/PO feed) / fct_event (PO events)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| EBELN | CHAR(10) | N | PK | n_po_sk | purchasing document number |
| EKGRP | CHAR(3) | N | | n_purchasing_group_sk | purchasing group |
| BEDAT | DATS(8) | N | | d_po_date | PO date |
| ERDAT | DATS(8) | Y | | ts_created | creation date |
| ERNAM | CHAR(12) | Y | | n_user_sk | created by |
| AEDAT | DATS(8) | Y | | unmapped | change date |
| AENAM | CHAR(12) | Y | | unmapped | changed by |
| LIFNR | CHAR(10) | Y | FK(LFA1) | n_vendor_sk | vendor |
| EKORG | CHAR(4) | Y | | n_purchasing_org_sk | purchasing organization |
| BUKRS | CHAR(4) | Y | FK(T001) | n_company_code_sk | company code |
| WAERS | CUKY C(5) | Y | | n_doc_crcy_sk | currency |
| BSART | CHAR(4) | Y | | n_po_type_sk | PO type |
| BSTYP | CHAR(1) | Y | | unmapped | purchasing doc category |
| LOEKZ | CHAR(1) | Y | | unmapped | deletion indicator |
| STATU | CHAR(1) | Y | | n_po_status_sk | status |
| FRGKE | CHAR(1) | Y | | unmapped | release indicator |
| FRGGR | CHAR(2) | Y | | unmapped | release group |
| FRGSX | CHAR(2) | Y | | unmapped | release code |
| FRGW1 | DATS(8) | Y | | unmapped | release date 1 |
| LPONR | NUMC(5) | Y | | unmapped | last item number |
| KNUMV | CHAR(10) | Y | | unmapped | document condition number |
| KALSK | CHAR(2) | Y | | unmapped | account assignment group (vendor) |
| ZTERM | CHAR(2) | Y | | n_payment_terms_sk | payment terms |
| INCO1 | CHAR(3) | Y | | unmapped | incoterms 1 |
| INCO2 | CHAR(28) | Y | | unmapped | incoterms 2 |
| INCO2_L | CHAR(70) | Y | | unmapped | incoterms location long |
| INCO3_L | CHAR(70) | Y | | unmapped | incoterms 3 long |
| ZBD1T | NUMC(3) | Y | | unmapped | cash discount days 1 |
| ZBD1P | DEC(5,2) | Y | | unmapped | cash discount % 1 |
| ZBD2T | NUMC(3) | Y | | unmapped | cash discount days 2 |
| ZBD2P | DEC(5,2) | Y | | unmapped | cash discount % 2 |
| ZBD3T | NUMC(3) | Y | | unmapped | net days |
| VERKF | CHAR(30) | Y | | unmapped | salesperson |
| TELF1 | CHAR(16) | Y | | unmapped | telephone buyer |
| KDATB | DATS(8) | Y | | unmapped | valid-from contract |
| KDATE | DATS(8) | Y | | unmapped | valid-to contract |
| UNSEZ | CHAR(30) | Y | | unmapped | our message |
| LIFNR_L | CHAR(10) | Y | | unmapped | long vendor |
| JMZAH | NUMC(4) | Y | | unmapped | item count |
| RESWK | CHAR(4) | Y | | unmapped | supplying plant |
| KFRGS | CHAR(1) | Y | | unmapped | release strategy |
| EKGRP_L | CHAR(3) | Y | | unmapped | long purchasing group |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### EKPO
- grain: one row per purchasing document item
- fsdm_anchor: fsi_d_contract (PO line positions)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| EBELN | CHAR(10) | N | PK | n_po_sk | purchasing document |
| EBELP | CHAR(5) | N | PK | n_po_item_sk | item number |
| LOEKZ | CHAR(1) | Y | | unmapped | deletion indicator item |
| STATU | CHAR(1) | Y | | n_po_item_status_sk | item status |
| MATNR | CHAR(18) | Y | FK(MARA) | n_material_sk | material |
| TXZ01 | CHAR(40) | Y | | n_item_text | short text |
| MENGE | QUAN(13,3) | Y | | n_order_qty | order quantity |
| MEINS | UNIT C(3) | Y | | n_po_uom_sk | order unit |
| BPRME | UNIT C(3) | Y | | unmapped | price unit |
| BPUMZ | NUMC(5) | Y | | unmapped | conversion to order unit |
| BPUMN | NUMC(5) | Y | | unmapped | conversion denominator |
| NETPR | CURR(13,2) | Y | | n_net_price | net price |
| NETWR | CURR(13,2) | Y | | n_net_amount | net value item |
| BRTWR | CURR(13,2) | Y | | n_gross_amount | gross value item |
| WAERS | CUKY C(5) | Y | | n_doc_crcy_sk | currency |
| LIFNR | CHAR(10) | Y | | n_vendor_sk | vendor (item) |
| WERKS | CHAR(4) | Y | | n_plant_sk | receiving plant |
| LGORT | CHAR(3) | Y | | unmapped | storage location |
| EINDT | DATS(8) | Y | | d_delivery_date | delivery date item |
| BUKRS | CHAR(4) | Y | | n_company_code_sk | company code (item) |
| KOSTL | CHAR(10) | Y | | n_cost_center_sk | cost center |
| SAKNR | CHAR(10) | Y | | n_gl_account_sk | G/L account |
| KOKRS | CHAR(4) | Y | | n_controlling_area_sk | controlling area |
| AUFNR | CHAR(12) | Y | | n_order_sk | order |
| PSPNR | NUMC(8) | Y | | n_wbs_internal_sk | WBS element |
| ANLN1 | CHAR(12) | Y | | n_asset_sk | asset |
| ANLN2 | CHAR(4) | Y | | n_sub_asset_sk | sub-asset |
| KDAUF | CHAR(10) | Y | | n_sales_order_sk | sales order |
| KDPOS | NUMC(6) | Y | | n_sales_order_item | sales order item |
| MATKL | CHAR(9) | Y | | n_material_group_sk | material group |
| EKGRP | CHAR(3) | Y | | n_purchasing_group_sk | purchasing group item |
| INFNR | CHAR(10) | Y | | n_info_record_sk | purchasing info record |
| LPEIN | CHAR(1) | Y | | unmapped | vendor confirmation control |
| REPOS | CHAR(1) | Y | | unmapped | invoice receipt indicator |
| WEORA | CHAR(1) | Y | | unmapped | GR-based invoice verification |
| KZABS | CHAR(1) | Y | | unmapped | GR non-valuated flag |
| BEDAT | DATS(8) | Y | | d_po_date_item | PO date (item) |
| XBLNR | CHAR(16) | Y | | n_ref_doc_no | reference document |
| ZTERM | CHAR(2) | Y | | n_payment_terms_sk | payment terms item |
| KOLIF | CHAR(1) | Y | | unmapped | fixed vendor flag |
| RETPO | CHAR(1) | Y | | unmapped | returns item flag |
| PACKNO | CHAR(10) | Y | | unmapped | package number |
| MATNR_L | CHAR(40) | Y | | unmapped | long material |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### EKBE
- grain: one row per PO history line (goods receipt / invoice receipt history)
- fsdm_anchor: fct_event (PO history events) / fct_journal (GR/IR postings via ACDOCA)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| EBELN | CHAR(10) | N | PK | n_po_sk | purchasing document |
| EBELP | CHAR(5) | N | PK | n_po_item_sk | item |
| ZEILE | CHAR(3) | N | PK | n_po_history_line | history line |
| VGABE | CHAR(1) | N | | n_txn_type_sk | transaction type (1 GR, 2 GI, 3 invoice) |
| BEWTP | CHAR(1) | N | | unmapped | history category (E/S/L) |
| BWART | CHAR(3) | Y | | n_movement_type_sk | movement type |
| MENGE | QUAN(13,3) | Y | | n_quantity | quantity |
| DMBTR | CURR(13,2) | Y | | n_amount_func_ccy | amount in local crcy |
| WRBTR | CURR(13,2) | Y | | n_amount_doc_ccy | amount doc crcy |
| WAERS | CUKY C(5) | Y | | n_doc_crcy_sk | currency |
| BELNR | CHAR(10) | Y | | n_doc_no | accounting document |
| GJAHR | NUMC(4) | Y | | n_fisc_year | fiscal year |
| BUZEI | NUMC(3) | Y | | n_doc_line | line item |
| XBLNR | CHAR(16) | Y | | n_ref_doc_no | reference document |
| BLDAT | DATS(8) | Y | | d_doc_date | document date |
| BUDAT | DATS(8) | Y | | d_posting_date | posting date |
| CPUDT | DATS(8) | Y | | unmapped | day of entry |
| CPUTM | TIMS(6) | Y | | unmapped | time of entry |
| REBEL | CHAR(10) | Y | | unmapped | invoice doc (ref) |
| REBEI | NUMC(3) | Y | | unmapped | invoice line (ref) |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### EKET
- grain: one row per PO scheduling agreement schedule line
- fsdm_anchor: fsi_d_contract (schedule line positions)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| EBELN | CHAR(10) | N | PK | n_po_sk | purchasing document |
| EBELP | CHAR(5) | N | PK | n_po_item_sk | item |
| ETENR | CHAR(2) | N | PK | n_schedule_line_sk | schedule line number |
| EINDT | DATS(8) | Y | | d_delivery_date | delivery date |
| MENGE | QUAN(13,3) | Y | | n_schedule_qty | scheduled quantity |
| WMENG | QUAN(13,3) | Y | | n_received_qty | delivered quantity |
| LPEIN | CHAR(1) | Y | | unmapped | delivery completed flag |
| UZEIT | TIMS(6) | Y | | unmapped | delivery time |
| XLOEK | CHAR(1) | Y | | unmapped | deletion flag |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### RBKP
- grain: one row per invoice document header (MM invoice, logistics invoice verification)
- fsdm_anchor: fct_journal (invoice postings via ACDOCA) / fct_event (invoice events)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BELNR | CHAR(10) | N | PK | n_invoice_doc_sk | invoice document number |
| GJAHR | NUMC(4) | N | PK | n_fisc_year | fiscal year |
| BVORG | CHAR(10) | Y | | unmapped | business transaction (PO invoice) |
| LIFNR | CHAR(10) | Y | FK(LFA1) | n_vendor_sk | vendor |
| BUKRS | CHAR(4) | Y | | n_company_code_sk | company code |
| BLDAT | DATS(8) | Y | | d_doc_date | document date (invoice) |
| BUDAT | DATS(8) | Y | | d_posting_date | posting date |
| XBLNR | CHAR(16) | Y | | n_ref_doc_no | reference document (vendor invoice no.) |
| WAERS | CUKY C(5) | Y | | n_doc_crcy_sk | currency |
| WMWST1 | CURR(13,2) | Y | | n_tax_amount_doc_ccy | total tax amount |
| REBID | CHAR(2) | Y | | unmapped | invoice doc type |
| RMWWR | CURR(13,2) | Y | | n_invoice_amount_doc_ccy | invoice amount doc crcy |
| DMBTR | CURR(13,2) | Y | | n_amount_func_ccy | amount local crcy |
| STBLG | CHAR(10) | Y | | n_reversal_doc | reversal document |
| STJAH | NUMC(4) | Y | | unmapped | reversal year |
| XRECH | CHAR(1) | Y | | unmapped | invoice list flag |
| USNAM | CHAR(12) | Y | | n_user_sk | user |
| ERDAT | DATS(8) | Y | | ts_created | creation date |
| ERNAM | CHAR(12) | Y | | unmapped | created by |
| AEDAT | DATS(8) | Y | | unmapped | change date |
| AENAM | CHAR(12) | Y | | unmapped | changed by |
| CPUDT | DATS(8) | Y | | unmapped | entry date |
| CPUTM | TIMS(6) | Y | | unmapped | entry time |
| XNOPL | CHAR(1) | Y | | unmapped | not parked flag |
| GRSBU | CHAR(1) | Y | | unmapped | clearing flag |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### RSEG
- grain: one row per invoice document item
- fsdm_anchor: fct_journal (invoice line detail)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| BELNR | CHAR(10) | N | PK | n_invoice_doc_sk | invoice document |
| GJAHR | NUMC(4) | N | PK | n_fisc_year | fiscal year |
| BUZEI | NUMC(3) | N | PK | n_invoice_item_sk | line item |
| EBELN | CHAR(10) | Y | | n_po_sk | PO number |
| EBELP | CHAR(5) | Y | | n_po_item_sk | PO item |
| MATNR | CHAR(18) | Y | FK(MARA) | n_material_sk | material |
| TXZ01 | CHAR(40) | Y | | n_item_text | short text |
| MENGE | QUAN(13,3) | Y | | n_invoice_qty | invoice quantity |
| MEINS | UNIT C(3) | Y | | n_po_uom_sk | unit |
| WRBTR | CURR(13,2) | Y | | n_amount_doc_ccy | amount doc crcy |
| DMBTR | CURR(13,2) | Y | | n_amount_func_ccy | amount local |
| WMWST | CURR(13,2) | Y | | n_tax_amount_doc_ccy | tax amount |
| MWSKZ | CHAR(2) | Y | | n_tax_code_sk | tax code |
| WAERS | CUKY C(5) | Y | | n_doc_crcy_sk | currency |
| SHKZG | CHAR(1) | Y | | n_dr_cr_flag | debit/credit |
| HKONT | CHAR(10) | Y | | n_gl_account_sk | G/L account (expense) |
| KOSTL | CHAR(10) | Y | | n_cost_center_sk | cost center |
| AUFNR | CHAR(12) | Y | | n_order_sk | order |
| PSPNR | NUMC(8) | Y | | n_wbs_internal_sk | WBS element |
| ANLN1 | CHAR(12) | Y | | n_asset_sk | asset |
| ANLN2 | CHAR(4) | Y | | n_sub_asset_sk | sub-asset |
| WERKS | CHAR(4) | Y | | n_plant_sk | plant |
| LIFNR | CHAR(10) | Y | | n_vendor_sk | vendor item |
| XREF1 | CHAR(12) | Y | | unmapped | reference key 1 |
| XREF2 | CHAR(12) | Y | | unmapped | reference key 2 |
| XREF3 | CHAR(20) | Y | | unmapped | reference key 3 |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### MKPF
- grain: one row per material document header (goods movement)
- fsdm_anchor: fct_event (material movement events) / fct_journal (via ACDOCA)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| MBLNR | CHAR(10) | N | PK | n_mat_doc_sk | material document number |
| MJAHR | NUMC(4) | N | PK | n_mat_doc_year_sk | material document year |
| BLDAT | DATS(8) | N | | d_doc_date | document date |
| BUDAT | DATS(8) | N | | d_posting_date | posting date |
| XBLNR | CHAR(16) | Y | | n_ref_doc_no | reference document |
| BKTXT | CHAR(25) | Y | | n_doc_header_text | header text |
| BVORG | CHAR(10) | Y | | unmapped | business transaction |
| USNAM | CHAR(12) | Y | | n_user_sk | user |
| TCODE | CHAR(20) | Y | | unmapped | transaction code |
| CPUDT | DATS(8) | Y | | unmapped | entry date |
| CPUTM | TIMS(6) | Y | | unmapped | entry time |
| XAuto | CHAR(1) | Y | | unmapped | generated automatically flag |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### MSEG
- grain: one row per material document line item (goods movement line)
- fsdm_anchor: fct_event (movement line events) / fct_position (inventory positions)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| MBLNR | CHAR(10) | N | PK | n_mat_doc_sk | material document |
| MJAHR | NUMC(4) | N | PK | n_mat_doc_year_sk | year |
| ZEILE | CHAR(4) | N | PK | n_mat_doc_line_sk | line item |
| BWART | CHAR(3) | N | | n_movement_type_sk | movement type |
| MATNR | CHAR(18) | Y | FK(MARA) | n_material_sk | material |
| WERKS | CHAR(4) | Y | | n_plant_sk | plant |
| LGORT | CHAR(3) | Y | | n_storage_loc_sk | storage location |
| CHARG | CHAR(10) | Y | | n_batch_sk | batch |
| SOBKZ | CHAR(1) | Y | | unmapped | special stock indicator |
| KDAUF | CHAR(10) | Y | | n_sales_order_sk | sales order |
| KDPOS | NUMC(6) | Y | | n_sales_order_item | sales order item |
| EBELN | CHAR(10) | Y | | n_po_sk | PO number |
| EBELP | CHAR(5) | Y | | n_po_item_sk | PO item |
| MENGE | QUAN(13,3) | Y | | n_quantity | quantity |
| MEINS | UNIT C(3) | Y | | n_uom_sk | base unit |
| DMBTR | CURR(13,2) | Y | | n_amount_func_ccy | amount in local crcy |
| WRBTR | CURR(13,2) | Y | | n_amount_doc_ccy | amount doc crcy |
| WAERS | CUKY C(5) | Y | | n_doc_crcy_sk | currency |
| SHKZG | CHAR(1) | Y | | n_dr_cr_flag | debit/credit |
| HKONT | CHAR(10) | Y | | n_gl_account_sk | G/L account |
| KOSTL | CHAR(10) | Y | | n_cost_center_sk | cost center |
| LIFNR | CHAR(10) | Y | | n_vendor_sk | vendor |
| KUNNR | CHAR(10) | Y | | n_customer_sk | customer |
| AUFNR | CHAR(12) | Y | | n_order_sk | order |
| PSPNR | NUMC(8) | Y | | n_wbs_internal_sk | WBS element |
| ANLN1 | CHAR(12) | Y | | n_asset_sk | asset |
| ANLN2 | CHAR(4) | Y | | n_sub_asset_sk | sub-asset |
| XBLNR | CHAR(16) | Y | | n_ref_doc_no | reference document |
| BUDAT | DATS(8) | Y | | d_posting_date | posting date |
| BLDAT | DATS(8) | Y | | d_doc_date | document date |
| BELNR | CHAR(10) | Y | | n_doc_no | accounting document |
| GJAHR | NUMC(4) | Y | | n_fisc_year | fiscal year |
| BUZEI | NUMC(3) | Y | | n_doc_line | FI line item |
| SGTXT | CHAR(50) | Y | | n_line_text | line text |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### EINA
- grain: one row per purchasing info record (general level, vendor/material)
- fsdm_anchor: dim_product (sourced material / vendor-material dimension)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| INFNR | CHAR(10) | N | PK | n_info_record_sk | purchasing info record |
| LIFNR | CHAR(10) | Y | FK(LFA1) | n_vendor_sk | vendor |
| MATNR | CHAR(18) | Y | FK(MARA) | n_material_sk | material |
| EKGRP | CHAR(3) | Y | | n_purchasing_group_sk | purchasing group |
| EKORG | CHAR(4) | Y | | n_purchasing_org_sk | purchasing org |
| WAERS | CUKY C(5) | Y | | n_doc_crcy_sk | currency |
| MINBM | QUAN(13,3) | Y | | unmapped | minimum order quantity |
| NORBM | QUAN(13,3) | Y | | n_standard_qty | standard quantity |
| APLFZ | NUMC(3) | Y | | unmapped | delivery time in days |
| EKTPL | CHAR(2) | Y | | unmapped | purchasing group key plant |
| NETPR | CURR(13,2) | Y | | n_net_price | net price |
| PEINH | QUAN(5,0) | Y | | unmapped | price unit |
| BPRME | UNIT C(3) | Y | | n_price_uom_sk | price unit |
| BPUMZ | NUMC(5) | Y | | unmapped | conversion numerator |
| BPUMN | NUMC(5) | Y | | unmapped | conversion denominator |
| UMREN | NUMC(5) | Y | | unmapped | conversion to base unit |
| UMREZ | NUMC(5) | Y | | unmapped | conversion denominator base |
| LOHNB | CHAR(1) | Y | | unmapped | condition type flag |
| ZTERM | CHAR(2) | Y | | n_payment_terms_sk | payment terms |
| INCO1 | CHAR(3) | Y | | unmapped | incoterms 1 |
| INCO2 | CHAR(28) | Y | | unmapped | incoterms 2 |
| TOLVZ | DEC(3,2) | Y | | unmapped | tolerance overdelivery |
| UNTVZ | DEC(3,2) | Y | | unmapped | tolerance underdelivery |
| PRFRZ | NUMC(2) | Y | | unmapped | fixed vendor period |
| Datlb | DATS(8) | Y | | unmapped | valid-from |
| EKOLB | CHAR(10) | Y | | unmapped | vendor's material no. (old) |
| LIFNR_L | CHAR(10) | Y | | unmapped | long vendor |
| MATNR_L | CHAR(40) | Y | | unmapped | long material |
| XLOEK | CHAR(1) | Y | | unmapped | deletion flag |
| ERDAT | DATS(8) | Y | | ts_created | creation date |
| ERNAM | CHAR(12) | Y | | unmapped | created by |
| AEDAT | DATS(8) | Y | | unmapped | change date |
| AENAM | CHAR(12) | Y | | unmapped | changed by |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### EINE
- grain: one row per purchasing info record (purchasing org / plant level)
- fsdm_anchor: dim_product (plant-level sourcing / lead time feed)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| INFNR | CHAR(10) | N | PK | n_info_record_sk | info record |
| EKORG | CHAR(4) | N | PK | n_purchasing_org_sk | purchasing org |
| EKGRP | CHAR(3) | Y | | n_purchasing_group_sk | purchasing group |
| WERKS | CHAR(4) | N | PK | n_plant_sk | plant |
| LIFNR | CHAR(10) | Y | | n_vendor_sk | default vendor |
| MATNR | CHAR(18) | Y | FK(MARA) | n_material_sk | material |
| LOEKZ | CHAR(1) | Y | | unmapped | deletion flag plant |
| WAERS | CUKY C(5) | Y | | n_doc_crcy_sk | currency |
| MINBM | QUAN(13,3) | Y | | unmapped | minimum order qty |
| NORBM | QUAN(13,3) | Y | | n_standard_qty | standard qty |
| APLFZ | NUMC(3) | Y | | n_planned_delivery_days | planned delivery time |
| NETPR | CURR(13,2) | Y | | n_net_price | net price |
| PEINH | QUAN(5,0) | Y | | unmapped | price unit |
| BPRME | UNIT C(3) | Y | | n_price_uom_sk | price unit |
| BPUMZ | NUMC(5) | Y | | unmapped | conversion numerator |
| BPUMN | NUMC(5) | Y | | unmapped | conversion denominator |
| UMREN | NUMC(5) | Y | | unmapped | conversion to base |
| UMREZ | NUMC(5) | Y | | unmapped | conversion base |
| ZTERM | CHAR(2) | Y | | n_payment_terms_sk | payment terms |
| INCO1 | CHAR(3) | Y | | unmapped | incoterms 1 |
| INCO2 | CHAR(28) | Y | | unmapped | incoterms 2 |
| TOLVZ | DEC(3,2) | Y | | unmapped | overdelivery tolerance |
| UNTVZ | DEC(3,2) | Y | | unmapped | underdelivery tolerance |
| PRFRZ | NUMC(2) | Y | | unmapped | fixed vendor period |
| Datlb | DATS(8) | Y | | unmapped | valid-from |
| EKOLB | CHAR(10) | Y | | unmapped | vendor material no. |
| BSTMA | QUAN(13,3) | Y | | unmapped | max order qty |
| LZEIT | NUMC(3) | Y | | unmapped | total lead time |
| EKTPL | CHAR(2) | Y | | unmapped | source list flag plant |
| XLOEK | CHAR(1) | Y | | unmapped | deletion flag org |
| ERDAT | DATS(8) | Y | | ts_created | creation date |
| ERNAM | CHAR(12) | Y | | unmapped | created by |
| AEDAT | DATS(8) | Y | | unmapped | change date |
| AENAM | CHAR(12) | Y | | unmapped | changed by |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### MARA
- grain: one row per material (client-level material master)
- fsdm_anchor: dim_product (material dimension)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| MATNR | CHAR(18) | N | PK | n_material_sk | material number |
| ERNAM | CHAR(12) | Y | | unmapped | created by |
| ERDAT | DATS(8) | Y | | ts_created | creation date |
| AENAM | CHAR(12) | Y | | unmapped | changed by |
| AEDAT | DATS(8) | Y | | unmapped | change date |
| LAEDA | DATS(8) | Y | | unmapped | last change date |
| MTART | CHAR(4) | N | | n_material_type_sk | material type |
| MBRSH | CHAR(1) | Y | | unmapped | industry sector |
| MATKL | CHAR(9) | Y | | n_material_group_sk | material group |
| MEINS | UNIT C(3) | N | | n_base_uom_sk | base unit of measure |
| BISMT | CHAR(18) | Y | | unmapped | old material number |
| EXTWG | CHAR(18) | Y | | unmapped | external material group |
| GROES | CHAR(18) | Y | | unmapped | size/dimensions |
| VOLUM | QUAN(13,3) | Y | | unmapped | volume |
| VOLEH | UNIT C(3) | Y | | unmapped | volume unit |
| GEWEI | UNIT C(3) | Y | | unmapped | weight unit |
| GROSS | QUAN(13,3) | Y | | unmapped | gross weight |
| SPERR | CHAR(1) | Y | | unmapped | client-level block |
| LVORM | CHAR(1) | Y | | unmapped | deletion flag |
| LABST | QUAN(13,3) | Y | | unmapped | lab/office stock |
| LIFNR | CHAR(10) | Y | | unmapped | default vendor |
| XCHPF | CHAR(1) | Y | | unmapped | batch management flag |
| AUSME | UNIT C(3) | Y | | unmapped | issue unit |
| TRAGR | CHAR(4) | Y | | unmapped | transportation group |
| NORMT | CHAR(18) | Y | | unmapped | industry standard description |
| BISMT_L | CHAR(40) | Y | | unmapped | long old material no. |
| ATTYP | CHAR(2) | Y | | unmapped | material category |
| FORMT | CHAR(18) | Y | | unmapped | formula |
| MSTAE | CHAR(2) | Y | | unmapped | cross-plant material status |
| MSTDV | DATS(8) | Y | | unmapped | valid-from cross-plant status |
| MSTDE | DATS(8) | Y | | unmapped | valid-to |
| MTPOS_MARA | CHAR(2) | Y | | unmapped | generic material group |
| MAKTX | CHAR(40) | Y | | n_material_name | short description |
| MATNR_L | CHAR(40) | Y | | unmapped | long material number |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

## Module: HR (Human Resources)
### PA0000
- grain: one row per personnel number / validity period / infotype 0000 (actions)
- fsdm_anchor: fsdm_d_control (HR event control) / fct_event (hire/termination events)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| PERNR | NUMC(8) | N | PK | n_employee_sk | personnel number |
| SUBTY | CHAR(4) | N | PK | unmapped | subtype |
| OBJPS | CHAR(1) | N | PK | unmapped | object identification |
| SPRPS | CHAR(1) | N | PK | unmapped | lock flag |
| ENDDA | DATS(8) | N | PK | d_valid_to | validity end (9999-12-31 = open) |
| BEGDA | DATS(8) | N | PK | d_valid_from | validity start |
| SEQNR | NUMC(3) | N | PK | unmapped | sequence number |
| AEDTM | DATS(8) | Y | | unmapped | change date |
| UNAME | CHAR(12) | Y | | n_user_sk | changed by |
| HISTO | CHAR(1) | Y | | unmapped | historical flag |
| ITXEX | CHAR(1) | Y | | unmapped | text exists flag |
| REFEX | CHAR(1) | Y | | unmapped | reference exists flag |
| ORGEH | CHAR(8) | Y | | n_org_unit_sk | organizational unit |
| MASSN | CHAR(2) | Y | | n_action_reason_sk | action type |
| MASSG | CHAR(60) | Y | | unmapped | action reason text |
| GRUPP | CHAR(8) | Y | | unmapped | person group |
| SCHKZ | CHAR(8) | Y | | unmapped | work schedule rule |
| PLANS | CHAR(8) | Y | | n_position_sk | position |
| STELL | CHAR(8) | Y | | unmapped | job |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### PA0001
- grain: one row per personnel number / validity period / infotype 0001 (organizational assignment)
- fsdm_anchor: dim_org_unit (employee-org assignment feed)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| PERNR | NUMC(8) | N | PK | n_employee_sk | personnel number |
| SUBTY | CHAR(4) | N | PK | unmapped | subtype |
| OBJPS | CHAR(1) | N | PK | unmapped | object identification |
| SPRPS | CHAR(1) | N | PK | unmapped | lock flag |
| ENDDA | DATS(8) | N | PK | d_valid_to | validity end |
| BEGDA | DATS(8) | N | PK | d_valid_from | validity start |
| SEQNR | NUMC(3) | N | PK | unmapped | sequence number |
| AEDTM | DATS(8) | Y | | unmapped | change date |
| UNAME | CHAR(12) | Y | | n_user_sk | changed by |
| HISTO | CHAR(1) | Y | | unmapped | historical flag |
| ITXEX | CHAR(1) | Y | | unmapped | text exists flag |
| REFEX | CHAR(1) | Y | | unmapped | reference exists flag |
| ORGEH | CHAR(8) | Y | | n_org_unit_sk | organizational unit |
| PLANS | CHAR(8) | Y | | n_position_sk | position |
| STELL | CHAR(8) | Y | | n_job_sk | job |
| PERSG | CHAR(1) | Y | | unmapped | employee group |
| PERSK | CHAR(2) | Y | | unmapped | employee subgroup |
| VDSK1 | CHAR(2) | Y | | unmapped | cost center allocation |
| KOSTL | CHAR(10) | Y | | n_cost_center_sk | cost center |
| WERKS | CHAR(4) | Y | | n_plant_sk | plant |
| BUKRS | CHAR(4) | Y | | n_company_code_sk | company code |
| ANSVH | CHAR(2) | Y | | unmapped | work contract |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### PA0002
- grain: one row per personnel number / validity period / infotype 0002 (personal data)
- fsdm_anchor: fsdm_d_control (employee attributes; PII — tokenize)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| PERNR | NUMC(8) | N | PK | n_employee_sk | personnel number |
| SUBTY | CHAR(4) | N | PK | unmapped | subtype |
| OBJPS | CHAR(1) | N | PK | unmapped | object identification |
| SPRPS | CHAR(1) | N | PK | unmapped | lock flag |
| ENDDA | DATS(8) | N | PK | d_valid_to | validity end |
| BEGDA | DATS(8) | N | PK | d_valid_from | validity start |
| SEQNR | NUMC(3) | N | PK | unmapped | sequence number |
| AEDTM | DATS(8) | Y | | unmapped | change date |
| UNAME | CHAR(12) | Y | | n_user_sk | changed by |
| HISTO | CHAR(1) | Y | | unmapped | historical flag |
| ITXEX | CHAR(1) | Y | | unmapped | text exists flag |
| REFEX | CHAR(1) | Y | | unmapped | reference exists flag |
| NACHN | CHAR(40) | Y | | n_last_name_hash | surname (PII) |
| VORNA | CHAR(40) | Y | | n_first_name_hash | first name (PII) |
| GESCH | CHAR(1) | Y | | unmapped | gender |
| GBDAT | DATS(8) | Y | | d_birth_date | date of birth (PII) |
| GBLND | CHAR(3) | Y | | unmapped | country of birth |
| NATIO | CHAR(3) | Y | | n_nationality_sk | nationality |
| FAMST | CHAR(1) | Y | | unmapped | marital status |
| ANSSA | CHAR(2) | Y | | unmapped | social insurance area |
| GBDEP | CHAR(2) | Y | | unmapped | district of birth |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### PA0008
- grain: one row per personnel number / validity period / infotype 0008 (basic pay)
- fsdm_anchor: fct_position (compensation positions) / fsdm_d_disclosure (payroll aggregates)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| PERNR | NUMC(8) | N | PK | n_employee_sk | personnel number |
| SUBTY | CHAR(4) | N | PK | unmapped | subtype |
| OBJPS | CHAR(1) | N | PK | unmapped | object identification |
| SPRPS | CHAR(1) | N | PK | unmapped | lock flag |
| ENDDA | DATS(8) | N | PK | d_valid_to | validity end |
| BEGDA | DATS(8) | N | PK | d_valid_from | validity start |
| SEQNR | NUMC(3) | N | PK | unmapped | sequence number |
| AEDTM | DATS(8) | Y | | unmapped | change date |
| UNAME | CHAR(12) | Y | | n_user_sk | changed by |
| HISTO | CHAR(1) | Y | | unmapped | historical flag |
| ITXEX | CHAR(1) | Y | | unmapped | text exists flag |
| REFEX | CHAR(1) | Y | | unmapped | reference exists flag |
| TRFAR | CHAR(8) | Y | | unmapped | pay scale area (old) |
| TRFGB | DATS(8) | Y | | unmapped | pay scale area date |
| TRFGR | CHAR(2) | Y | | n_pay_grade_sk | pay scale group |
| TRFST | CHAR(2) | Y | | n_pay_scale_level_sk | pay scale level |
| BETRG | CURR(13,2) | Y | | n_pay_amount | amount (e.g., annual salary) |
| WAERS | CUKY C(5) | Y | | n_crcy_sk | currency |
| ANZHL | DEC(7,4) | Y | | unmapped | annual work hours factor |
| ZEINH | CHAR(3) | Y | | unmapped | time unit |
| LGART | CHAR(4) | Y | | n_wage_type_sk | wage type |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### PA0021
- grain: one row per personnel number / family member / validity / infotype 0021 (family/dependents)
- fsdm_anchor: fsdm_d_control (headcount/dependents control; PII)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| PERNR | NUMC(8) | N | PK | n_employee_sk | personnel number |
| SUBTY | CHAR(4) | N | PK | unmapped | subtype (child/spouse) |
| OBJPS | CHAR(1) | N | PK | unmapped | object identification |
| SPRPS | CHAR(1) | N | PK | unmapped | lock flag |
| ENDDA | DATS(8) | N | PK | d_valid_to | validity end |
| BEGDA | DATS(8) | N | PK | d_valid_from | validity start |
| SEQNR | NUMC(3) | N | PK | unmapped | sequence number |
| AEDTM | DATS(8) | Y | | unmapped | change date |
| UNAME | CHAR(12) | Y | | n_user_sk | changed by |
| HISTO | CHAR(1) | Y | | unmapped | historical flag |
| ITXEX | CHAR(1) | Y | | unmapped | text exists flag |
| REFEX | CHAR(1) | Y | | unmapped | reference exists flag |
| FANA1 | CHAR(40) | Y | | unmapped | last name dependent (PII) |
| FVOR1 | CHAR(40) | Y | | unmapped | first name dependent (PII) |
| FGBDT | DATS(8) | Y | | d_birth_date | dependent birth date (PII) |
| FGBLD | CHAR(3) | Y | | unmapped | dependent country of birth |
| F SEX | CHAR(1) | Y | | unmapped | dependent gender |
| FAMST | CHAR(1) | Y | | unmapped | dependent status |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

### T001P
- grain: one row per personnel area / personnel subarea (HR master of HR areas)
- fsdm_anchor: dim_org_unit (HR org dimension)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MANDT | MANDT C(3) | N | PK | n_tenant_sk | client |
| MOLGA | CHAR(2) | N | PK | n_country_grouping_sk | country grouping |
| PERNR_AREA | CHAR(2) | N | PK | n_personnel_area_sk | personnel area |
| PERSA | CHAR(4) | N | PK | n_personnel_subarea_sk | personnel subarea |
| BTEXT | CHAR(40) | Y | | n_org_name | subarea text |
| PTEXT | CHAR(40) | Y | | n_org_desc | area text |
| WERKS | CHAR(4) | Y | | n_plant_sk | plant |
| BUKRS | CHAR(4) | Y | | n_company_code_sk | company code |
| KOSTL | CHAR(10) | Y | | n_cost_center_sk | cost center of area |
| LIFNR | CHAR(10) | Y | | unmapped | vendor number of area |
| KUNNR | CHAR(10) | Y | | unmapped | customer number of area |
| ABKRS | CHAR(2) | Y | | unmapped | payroll area |
| VERAK | CHAR(12) | Y | | unmapped | responsible person |
| ORGEH | CHAR(8) | Y | | n_org_unit_sk | organizational unit |
| TIMESTAMP | DEC(15,0) | Y | | ts_extract | UTC timestamp |

## FSDM anchor summary
- fct_journal: ACDOCA (primary), BKPF, BSEG, BSIK, BSAK, BSID, BSAD, BSIS, BSAS, WITH_ITEM, ANEK, COEP, COBK, FEBEP, RBKP, RSEG
- fct_gl_balance: FAGLFLEXT (primary), GLPCT, COSP, COSS
- fct_event: KNC1, KNC3, FD10N aging sources (BSID/BSIK/BSAS/BSAD + KNC1/KNC3), FEBRE, VBFA, LIKP, LIPS, VBUK, VBAP, EKKO, EKBE, MKPF, MSEG, RBKP, VBRK, COBRA, PA0000
- fct_position: ANLA, ANLC, ANEP, ANLCV, COEP, VBRP, LIPS, MSEG, PA0008
- fsi_d_contract: LFBK, KNBK, BNKF, BNKT, EKKO, EKPO, EKET, VBAP, LIKP
- fsdm_d_control: SKB1, T003, LFB1, KNB1, COBRA, ANLB, VBUK, PA0000, PA0002, PA0021
- dim_org_unit: T001, T001K, T001W, LFA1, KNA1, LFB1, KNB1, BNKA, CSKS, CSKT, PA0001, T001P
- dim_product: SKA1, ANKT, MARA, EINA, EINE
- fsdm_d_disclosure: PA0008 (payroll aggregates only; PII fields hashed/tokenized)
