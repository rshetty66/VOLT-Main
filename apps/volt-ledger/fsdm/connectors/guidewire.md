# Guidewire InsuranceSuite — full source schema reference
# connector: CONN-GUIDEWIRE | status: MOCK | pattern: API_PULL | direction: INBOUND | auth: OAuth2 REST
# One file per application. Every module, every table, every column.
# NOTE: Guidewire is entity-based; "tables" below are InsuranceSuite domain entities
# exposed through the REST API (GET /policy/v1/policies, /billing/v1/accounts,
# /claim/v1/claims, etc.) across PolicyCenter, BillingCenter and ClaimCenter.

## Module: PolicyCenter — Policy
### Policy
- grain: one row per policy (master record spanning all periods)
- fsdm_anchor: fsi_d_contract
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PolicyId | VARCHAR2(30) | N | PK | n_contract_sk | Policy public ID |
| PolicyNumber | VARCHAR2(30) | N | | contract_number | Policy number |
| ProductCode | VARCHAR2(20) | N | | n_product_sk | Product / LOB code |
| AccountId | VARCHAR2(30) | N | FK(BillingAccount.AccountId) | n_account_sk | Insured billing account |
| OriginalInceptionDate | DATE | N | | inception_date | Original inception date |
| Status | VARCHAR2(20) | N | | contract_status | Active / Expired / Cancelled |
| LineOfBusiness | VARCHAR2(30) | Y | | lob_code | Personal Auto / Homeowners etc. |
| State | VARCHAR2(2) | Y | | state_code | Policy state code |
| UnderwritingCompany | VARCHAR2(60) | Y | | carrier_name | Writing company |
| ProducerCode | VARCHAR2(30) | Y | | producer_code | Producer of record |
| Currency | VARCHAR2(3) | N | | currency_code | ISO currency |
| CreatedDate | TIMESTAMP | N | | created_date | |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |

## Module: PolicyCenter — PolicyPeriod
### PolicyPeriod
- grain: one row per policy period (term)
- fsdm_anchor: fsi_d_contract
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PolicyPeriodId | VARCHAR2(30) | N | PK | n_contract_period_sk | Period public ID |
| PolicyId | VARCHAR2(30) | N | FK(Policy.PolicyId) | n_contract_sk | Parent policy |
| PolicyNumber | VARCHAR2(30) | N | | contract_number | Policy number |
| TermNumber | NUMBER(5) | N | | term_number | Sequential term number |
| EffectiveDate | DATE | N | | effective_date | Period effective date |
| ExpirationDate | DATE | N | | expiration_date | Period expiration date |
| Status | VARCHAR2(20) | N | | contract_status | In force / Cancelled / Expired |
| ProductCode | VARCHAR2(20) | N | | n_product_sk | Product code |
| State | VARCHAR2(2) | N | | state_code | US state code |
| PremiumAmount | NUMBER(19,4) | Y | | premium_amount | Written premium for the period |
| Currency | VARCHAR2(3) | N | | currency_code | ISO currency |
| CancellationDate | DATE | Y | | cancellation_date | Mid-term cancellation, if any |
| RenewalPeriodId | VARCHAR2(30) | Y | FK(PolicyPeriod.PolicyPeriodId) | renewal_period_id | Renewed-into period |
| PriorPeriodId | VARCHAR2(30) | Y | FK(PolicyPeriod.PolicyPeriodId) | prior_period_id | Prior period public ID |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | REST payload last update |

## Module: PolicyCenter — PolicyLine
### PolicyLine
- grain: one row per policy line (LOB segment within a period)
- fsdm_anchor: fsi_d_contract
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PolicyLineId | VARCHAR2(30) | N | PK | n_contract_line_sk | Line public ID |
| PolicyPeriodId | VARCHAR2(30) | N | FK(PolicyPeriod.PolicyPeriodId) | n_contract_period_sk | Parent period |
| LineCode | VARCHAR2(30) | N | | lob_code | Line of business code |
| LineName | VARCHAR2(120) | Y | | contract_line_name | Line display name |
| Status | VARCHAR2(20) | N | | contract_status | Bound / Unbound |
| EffectiveDate | DATE | N | | effective_date | Line effective date |
| ExpirationDate | DATE | N | | expiration_date | Line expiration date |
| PremiumAmount | NUMBER(19,4) | Y | | premium_amount | Line written premium |
| Currency | VARCHAR2(3) | N | | currency_code | ISO currency |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |

## Module: PolicyCenter — Coverage
### Coverage
- grain: one row per coverage on a policy line
- fsdm_anchor: fsi_d_contract
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| CoverageId | VARCHAR2(30) | N | PK | n_coverage_sk | Coverage public ID |
| PolicyLineId | VARCHAR2(30) | N | FK(PolicyLine.PolicyLineId) | n_contract_line_sk | Parent line |
| PolicyPeriodId | VARCHAR2(30) | N | FK(PolicyPeriod.PolicyPeriodId) | n_contract_period_sk | Parent period |
| CoverageCode | VARCHAR2(30) | N | | coverage_code | Coverage type code |
| CoverageName | VARCHAR2(255) | Y | | coverage_name | Coverage description |
| LimitAmount | NUMBER(19,4) | Y | | limit_amount | Coverage limit |
| DeductibleAmount | NUMBER(19,4) | Y | | deductible_amount | Deductible |
| PremiumAmount | NUMBER(19,4) | Y | | premium_amount | Coverage premium |
| Currency | VARCHAR2(3) | N | | currency_code | ISO currency |
| EffectiveDate | DATE | N | | effective_date | |
| ExpirationDate | DATE | N | | expiration_date | |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |

## Module: PolicyCenter — InsuredRisk
### PolicyRisk
- grain: one row per insured risk (insured object: vehicle, property, location)
- fsdm_anchor: fsi_d_contract
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PolicyRiskId | VARCHAR2(30) | N | PK | n_insured_object_sk | Risk public ID |
| PolicyLineId | VARCHAR2(30) | N | FK(PolicyLine.PolicyLineId) | n_contract_line_sk | Parent line |
| PolicyPeriodId | VARCHAR2(30) | N | FK(PolicyPeriod.PolicyPeriodId) | n_contract_period_sk | Parent period |
| RiskCode | VARCHAR2(30) | N | | insured_object_code | Vehicle / Dwelling / Location code |
| RiskDescription | VARCHAR2(255) | Y | | insured_object_desc | VIN, address, etc. |
| RiskNumber | VARCHAR2(30) | Y | | insured_object_number | Unit number |
| EffectiveDate | DATE | N | | effective_date | |
| ExpirationDate | DATE | N | | expiration_date | |
| PremiumAmount | NUMBER(19,4) | Y | | premium_amount | Risk premium |
| Currency | VARCHAR2(3) | N | | currency_code | ISO currency |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |

## Module: PolicyCenter — Term
### PolicyTerm
- grain: one row per policy term / rating term on a line
- fsdm_anchor: fsi_d_contract
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PolicyTermId | VARCHAR2(30) | N | PK | n_term_sk | Term public ID |
| PolicyLineId | VARCHAR2(30) | N | FK(PolicyLine.PolicyLineId) | n_contract_line_sk | Parent line |
| TermCode | VARCHAR2(30) | N | | term_code | Term pattern code |
| TermNumber | NUMBER(5) | N | | term_number | Term sequence |
| EffectiveDate | DATE | N | | effective_date | Term effective date |
| ExpirationDate | DATE | N | | expiration_date | Term expiration date |
| BasePremium | NUMBER(19,4) | Y | | premium_amount | Base term premium |
| Currency | VARCHAR2(3) | N | | currency_code | ISO currency |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |

## Module: PolicyCenter — Premium
### PolicyPremium
- grain: one row per premium transaction / installment on a policy period
- fsdm_anchor: fct_position
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PremiumId | VARCHAR2(30) | N | PK | n_position_sk | Premium public ID |
| PolicyPeriodId | VARCHAR2(30) | N | FK(PolicyPeriod.PolicyPeriodId) | n_contract_period_sk | Parent period |
| BillingAccountId | VARCHAR2(30) | N | FK(BillingAccount.AccountId) | n_account_sk | Billed account |
| PremiumType | VARCHAR2(30) | N | | position_type | Written / Earned / Unearned / Installment |
| Amount | NUMBER(19,4) | N | | amount | Premium amount |
| TaxAmount | NUMBER(19,4) | Y | | tax_amount | Taxes/surcharges on premium |
| CommissionAmount | NUMBER(19,4) | Y | | commission_amount | Commission on premium |
| Currency | VARCHAR2(3) | N | | currency_code | ISO currency |
| EffectiveDate | DATE | N | | effective_date | Premium effective date |
| TransactionDate | DATE | N | | transaction_date | Booking date |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |

## Module: PolicyCenter — Endorsement
### Endorsement
- grain: one row per endorsement (mid-term policy change transaction)
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| EndorsementId | VARCHAR2(30) | N | PK | event_id | Endorsement public ID |
| PolicyPeriodId | VARCHAR2(30) | N | FK(PolicyPeriod.PolicyPeriodId) | n_contract_period_sk | Amended period |
| EndorsementNumber | VARCHAR2(30) | N | | event_number | Endorsement number |
| EndorsementType | VARCHAR2(30) | Y | | event_type | Add coverage / Change limit / Cancel etc. |
| Status | VARCHAR2(20) | N | | event_stage | Quoted / Bound / Issued |
| EffectiveDate | DATE | N | | event_date | Endorsement effective date |
| PremiumChangeAmount | NUMBER(19,4) | Y | | amount | Premium delta from endorsement |
| Currency | VARCHAR2(3) | N | | currency_code | ISO currency |
| Description | VARCHAR2(4000) | Y | | description | Change description |
| ApprovedByUserId | VARCHAR2(30) | Y | | approved_by | Approver user public ID |
| CreatedDate | TIMESTAMP | N | | created_date | |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |

## Module: PolicyCenter — Renewal
### Renewal
- grain: one row per renewal transaction generating the next period
- fsdm_anchor: fsi_d_contract
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| RenewalId | VARCHAR2(30) | N | PK | n_renewal_sk | Renewal public ID |
| ExpiringPeriodId | VARCHAR2(30) | N | FK(PolicyPeriod.PolicyPeriodId) | n_contract_period_sk | Expiring period |
| RenewedPeriodId | VARCHAR2(30) | Y | FK(PolicyPeriod.PolicyPeriodId) | renewal_period_id | New period created |
| RenewalNumber | VARCHAR2(30) | Y | | contract_number | Renewal quote number |
| Status | VARCHAR2(20) | N | | contract_status | Quoted / Bound / Issued / Declined |
| RenewalEffectiveDate | DATE | N | | effective_date | Renewal effective date |
| RenewalPremiumAmount | NUMBER(19,4) | Y | | premium_amount | Renewal written premium |
| PremiumChangePct | NUMBER(9,4) | Y | | premium_change_pct | Year-over-year premium change % |
| Currency | VARCHAR2(3) | N | | currency_code | ISO currency |
| OfferedDate | DATE | Y | | event_date | Renewal offer date |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |

## Module: PolicyCenter — Cancellation
### Cancellation
- grain: one row per cancellation transaction on a policy period
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| CancellationId | VARCHAR2(30) | N | PK | event_id | Cancellation public ID |
| PolicyPeriodId | VARCHAR2(30) | N | FK(PolicyPeriod.PolicyPeriodId) | n_contract_period_sk | Cancelled period |
| CancellationCode | VARCHAR2(30) | N | | event_type | Insured request / Nonpayment / Underwriting |
| CancellationReason | VARCHAR2(255) | Y | | description | Reason text |
| Status | VARCHAR2(20) | N | | event_stage | Requested / Approved / Effective |
| EffectiveDate | DATE | N | | event_date | Cancellation effective date |
| RefundAmount | NUMBER(19,4) | Y | | amount | Pro-rata refund amount |
| Currency | VARCHAR2(3) | N | | currency_code | ISO currency |
| RequestedByUserId | VARCHAR2(30) | Y | | requested_by | Requesting user public ID |
| CreatedDate | TIMESTAMP | N | | created_date | |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |

## Module: PolicyCenter — PolicyContact
### PolicyContact
- grain: one row per contact role on a policy (insured, lienholder, etc.)
- fsdm_anchor: fsi_d_contract
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PolicyContactId | VARCHAR2(30) | N | PK | n_party_sk | Contact role public ID |
| PolicyPeriodId | VARCHAR2(30) | N | FK(PolicyPeriod.PolicyPeriodId) | n_contract_period_sk | Parent period |
| ContactId | VARCHAR2(30) | N | FK(Contact.ContactId) | n_contact_sk | Underlying contact |
| RoleCode | VARCHAR2(30) | N | | party_role_code | Insured / NamedInsured / Lienholder etc. |
| DisplayName | VARCHAR2(255) | Y | | party_name | Contact display name |
| Email | VARCHAR2(120) | Y | | email | Primary email |
| Phone | VARCHAR2(40) | Y | | phone | Primary phone |
| EffectiveDate | DATE | N | | effective_date | Role effective date |
| ExpirationDate | DATE | N | | expiration_date | Role expiration date |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |

## Module: PolicyCenter — PolicyAddress
### PolicyAddress
- grain: one row per address on a policy (mailing, garaging, risk location)
- fsdm_anchor: fsi_d_contract
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PolicyAddressId | VARCHAR2(30) | N | PK | n_address_sk | Address public ID |
| PolicyPeriodId | VARCHAR2(30) | N | FK(PolicyPeriod.PolicyPeriodId) | n_contract_period_sk | Parent period |
| PolicyRiskId | VARCHAR2(30) | Y | FK(PolicyRisk.PolicyRiskId) | n_insured_object_sk | Linked risk, if any |
| AddressType | VARCHAR2(30) | N | | address_type | Mailing / Garaging / RiskLocation |
| AddressLine1 | VARCHAR2(255) | N | | address_line1 | |
| AddressLine2 | VARCHAR2(255) | Y | | address_line2 | |
| City | VARCHAR2(80) | N | | city | |
| State | VARCHAR2(2) | N | | state_code | |
| PostalCode | VARCHAR2(20) | N | | postal_code | |
| Country | VARCHAR2(2) | N | | country_code | ISO country |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |

## Module: BillingCenter — Account
### BillingAccount
- grain: one row per billing account (policyholder payer account)
- fsdm_anchor: fsi_d_contract
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| AccountId | VARCHAR2(30) | N | PK | n_account_sk | Account public ID |
| AccountNumber | VARCHAR2(30) | N | | account_number | Billing account number |
| PolicyPeriodId | VARCHAR2(30) | Y | FK(PolicyPeriod.PolicyPeriodId) | n_contract_period_sk | Primary policy period |
| AccountName | VARCHAR2(255) | N | | account_name | Payer name |
| AccountType | VARCHAR2(30) | N | | account_type | Personal / Commercial |
| Status | VARCHAR2(20) | N | | account_status | Active / Closed / Suspended |
| Currency | VARCHAR2(3) | N | | currency_code | ISO currency |
| BillingMethod | VARCHAR2(30) | Y | | billing_method | Direct bill / Agency bill / EFT |
| DelinquencyStatus | VARCHAR2(20) | Y | | delinquency_status | Current / Delinquent |
| OutstandingBalance | NUMBER(19,4) | Y | | balance_amount | Total outstanding balance |
| CreatedDate | TIMESTAMP | N | | created_date | |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |

## Module: BillingCenter — BillingInvoice
### BillingInvoice
- grain: one row per billing invoice (statement of charges due)
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| InvoiceId | VARCHAR2(30) | N | PK | event_id | Invoice public ID |
| InvoiceNumber | VARCHAR2(30) | N | | event_number | Invoice number |
| AccountId | VARCHAR2(30) | N | FK(BillingAccount.AccountId) | n_account_sk | Billed account |
| PolicyPeriodId | VARCHAR2(30) | Y | FK(PolicyPeriod.PolicyPeriodId) | n_contract_period_sk | Related period |
| InvoiceType | VARCHAR2(30) | N | | event_type | Initial / Installment / Endorsement / Cancellation |
| Status | VARCHAR2(20) | N | | event_stage | Open / Paid / Written off / Voided |
| DueDate | DATE | N | | due_date | Payment due date |
| InvoiceDate | DATE | N | | event_date | Invoice issue date |
| BilledAmount | NUMBER(19,4) | N | | amount | Total billed |
| PaidAmount | NUMBER(19,4) | Y | | paid_amount | Amount paid against invoice |
| BalanceAmount | NUMBER(19,4) | Y | | balance_amount | Remaining balance |
| Currency | VARCHAR2(3) | N | | currency_code | ISO currency |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |

## Module: BillingCenter — Payment
### Payment
- grain: one row per payment received against the account
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PaymentId | VARCHAR2(30) | N | PK | event_id | Payment public ID |
| PaymentNumber | VARCHAR2(30) | Y | | event_number | Payment reference number |
| AccountId | VARCHAR2(30) | N | FK(BillingAccount.AccountId) | n_account_sk | Payer account |
| InvoiceId | VARCHAR2(30) | Y | FK(BillingInvoice.InvoiceId) | related_event_id | Invoice applied to |
| PaymentMethod | VARCHAR2(30) | N | | event_type | EFT / Check / Card / Cash |
| PaymentAmount | NUMBER(19,4) | N | | amount | Payment amount |
| Currency | VARCHAR2(3) | N | | currency_code | ISO currency |
| PaymentDate | DATE | N | | event_date | Date payment received |
| Status | VARCHAR2(20) | N | | event_stage | Cleared / Reversed / NSF |
| UnappliedAmount | NUMBER(19,4) | Y | | unapplied_amount | Portion not yet applied |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |

## Module: BillingCenter — PaymentPlan
### PaymentPlan
- grain: one row per payment plan (installment schedule on an account)
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PaymentPlanId | VARCHAR2(30) | N | PK | control_id | Plan public ID |
| AccountId | VARCHAR2(30) | N | FK(BillingAccount.AccountId) | n_account_sk | Account on plan |
| PolicyPeriodId | VARCHAR2(30) | Y | FK(PolicyPeriod.PolicyPeriodId) | n_contract_period_sk | Related period |
| PlanType | VARCHAR2(30) | N | | plan_type | Full pay / Down payment / Installments |
| DownPaymentAmount | NUMBER(19,4) | Y | | down_payment_amount | Initial down payment |
| DownPaymentPct | NUMBER(9,4) | Y | | down_payment_pct | Down payment % |
| InstallmentCount | NUMBER(5) | Y | | installment_count | Number of installments |
| InstallmentAmount | NUMBER(19,4) | Y | | installment_amount | Amount per installment |
| Status | VARCHAR2(20) | N | | control_status | Active / Completed / Cancelled |
| Currency | VARCHAR2(3) | N | | currency_code | ISO currency |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |

## Module: BillingCenter — Charge
### Charge
- grain: one row per charge (premium, fee, tax line billed on an account)
- fsdm_anchor: fct_position
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| ChargeId | VARCHAR2(30) | N | PK | n_position_sk | Charge public ID |
| AccountId | VARCHAR2(30) | N | FK(BillingAccount.AccountId) | n_account_sk | Charged account |
| PolicyPeriodId | VARCHAR2(30) | Y | FK(PolicyPeriod.PolicyPeriodId) | n_contract_period_sk | Related period |
| InvoiceId | VARCHAR2(30) | Y | FK(BillingInvoice.InvoiceId) | related_event_id | Invoice line belongs to |
| ChargeType | VARCHAR2(30) | N | | position_type | Premium / Fee / Tax / Commission adjustment |
| ChargeCode | VARCHAR2(30) | Y | | charge_code | Charge category code |
| Amount | NUMBER(19,4) | N | | amount | Charge amount |
| EffectiveDate | DATE | N | | effective_date | Charge effective date |
| Status | VARCHAR2(20) | N | | position_status | Billed / Paid / Reversed / Waived |
| Currency | VARCHAR2(3) | N | | currency_code | ISO currency |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |

## Module: BillingCenter — Delinquency
### Delinquency
- grain: one row per delinquency process/event on an account
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| DelinquencyId | VARCHAR2(30) | N | PK | event_id | Delinquency public ID |
| AccountId | VARCHAR2(30) | N | FK(BillingAccount.AccountId) | n_account_sk | Delinquent account |
| DelinquencyStage | VARCHAR2(30) | N | | event_stage | Notice / Suspension / Cancellation referral |
| ReasonCode | VARCHAR2(30) | N | | event_type | Nonpayment / Unapplied funds |
| TriggerDate | DATE | N | | event_date | Delinquency trigger date |
| AmountDue | NUMBER(19,4) | N | | amount | Past-due amount |
| Currency | VARCHAR2(3) | N | | currency_code | ISO currency |
| Status | VARCHAR2(20) | N | | event_status | Open / Cured / Escalated |
| CuredDate | DATE | Y | | close_date | Date cured, if any |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |

## Module: BillingCenter — Commission
### Commission
- grain: one row per commission statement line earned on a policy
- fsdm_anchor: fct_position
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| CommissionId | VARCHAR2(30) | N | PK | n_position_sk | Commission public ID |
| AccountId | VARCHAR2(30) | N | FK(BillingAccount.AccountId) | n_account_sk | Account earning commission |
| PolicyPeriodId | VARCHAR2(30) | Y | FK(PolicyPeriod.PolicyPeriodId) | n_contract_period_sk | Commissioned period |
| ProducerCode | VARCHAR2(30) | N | | producer_code | Producer public ID / code |
| CommissionType | VARCHAR2(30) | N | | position_type | New business / Renewal / Endorsement |
| CommissionRate | NUMBER(9,4) | Y | | rate | Commission rate % |
| CommissionAmount | NUMBER(19,4) | N | | amount | Commission amount |
| Currency | VARCHAR2(3) | N | | currency_code | ISO currency |
| EarnedDate | DATE | Y | | effective_date | Date commission earned |
| PaidDate | DATE | Y | | paid_date | Date commission paid |
| Status | VARCHAR2(20) | N | | position_status | Accrued / Paid / Reversed |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |

## Module: BillingCenter — PaymentInstrument
### PaymentInstrument
- grain: one row per stored payment instrument (bank account / card) on an account
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| InstrumentId | VARCHAR2(30) | N | PK | control_id | Instrument public ID |
| AccountId | VARCHAR2(30) | N | FK(BillingAccount.AccountId) | n_account_sk | Owning account |
| InstrumentType | VARCHAR2(30) | N | | control_type | BankAccount / CreditCard / DebitCard |
| InstrumentToken | VARCHAR2(60) | Y | | token | Tokenized reference (no PAN stored) |
| BankName | VARCHAR2(120) | Y | | bank_name | Bank name for EFT |
| RoutingNumber | VARCHAR2(20) | Y | | routing_number | ABA routing number |
| IsDefault | VARCHAR2(5) | N | | is_default | Default instrument flag |
| ExpiryDate | DATE | Y | | expiry_date | Card expiry, if any |
| Status | VARCHAR2(20) | N | | control_status | Active / Expired / Revoked |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |

## Module: BillingCenter — InvoiceStream
### InvoiceStream
- grain: one row per invoice stream (scheduled billing sequence on an account)
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| InvoiceStreamId | VARCHAR2(30) | N | PK | control_id | Stream public ID |
| AccountId | VARCHAR2(30) | N | FK(BillingAccount.AccountId) | n_account_sk | Owning account |
| PolicyPeriodId | VARCHAR2(30) | Y | FK(PolicyPeriod.PolicyPeriodId) | n_contract_period_sk | Related period |
| StreamType | VARCHAR2(30) | N | | stream_type | Full / Installment / Pay-as-you-go |
| NextInvoiceDate | DATE | Y | | next_event_date | Next scheduled invoice date |
| TotalBilledAmount | NUMBER(19,4) | Y | | cumulative_amount | Cumulative billed on stream |
| Currency | VARCHAR2(3) | N | | currency_code | ISO currency |
| Status | VARCHAR2(20) | N | | control_status | Active / Suspended / Closed |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |

## Module: ClaimCenter — Claim
### Claim
- grain: one row per claim
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| ClaimId | VARCHAR2(30) | N | PK | event_id | Claim public ID |
| ClaimNumber | VARCHAR2(30) | N | | event_number | Claim number |
| PolicyId | VARCHAR2(30) | N | FK(Policy.PolicyId) | n_contract_sk | Related policy |
| PolicyPeriodId | VARCHAR2(30) | Y | FK(PolicyPeriod.PolicyPeriodId) | n_contract_period_sk | Related period |
| LossDate | DATE | N | | loss_date | Date of loss |
| ReportedDate | DATE | N | | event_date | Date claim reported |
| LossType | VARCHAR2(30) | Y | | event_type | Collision / Liability / Property etc. |
| Status | VARCHAR2(20) | N | | event_stage | Open / Closed / Reopened |
| State | VARCHAR2(2) | Y | | state_code | Loss state |
| Description | VARCHAR2(4000) | Y | | description | Loss description |
| TotalIncurred | NUMBER(19,4) | Y | | amount | Total incurred (reserve + paid) |
| TotalPaid | NUMBER(19,4) | Y | | paid_amount | Total paid to date |
| ReserveAmount | NUMBER(19,4) | Y | | reserve_amount | Outstanding reserve |
| Currency | VARCHAR2(3) | N | | currency_code | ISO currency |
| ClosedDate | DATE | Y | | close_date | Claim closure date |
| ReopenedDate | DATE | Y | | reopen_date | Reopen date, if any |
| AssignedUserId | VARCHAR2(30) | Y | | assigned_user_id | Handler user public ID |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | REST payload last update |

## Module: ClaimCenter — Exposure
### Exposure
- grain: one row per claim exposure (coverage-level detail)
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| ExposureId | VARCHAR2(30) | N | PK | event_line_id | Exposure public ID |
| ClaimId | VARCHAR2(30) | N | FK(Claim.ClaimId) | event_id | Parent claim |
| CoverageId | VARCHAR2(30) | Y | FK(Coverage.CoverageId) | n_coverage_sk | Coverage on the exposure |
| CoverageCode | VARCHAR2(30) | N | | coverage_code | Coverage code |
| ExposureType | VARCHAR2(30) | Y | | event_type | First party / Third party |
| Status | VARCHAR2(20) | N | | event_stage | Open / Closed |
| IncurredAmount | NUMBER(19,4) | Y | | amount | Incurred on this exposure |
| PaidAmount | NUMBER(19,4) | Y | | paid_amount | Paid on this exposure |
| ReserveAmount | NUMBER(19,4) | Y | | reserve_amount | Reserve on this exposure |
| Currency | VARCHAR2(3) | N | | currency_code | ISO currency |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |

## Module: ClaimCenter — ClaimParty
### ClaimContact
- grain: one row per party role on a claim (claimant, insured, attorney, vendor)
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| ClaimContactId | VARCHAR2(30) | N | PK | event_party_sk | Claim contact role public ID |
| ClaimId | VARCHAR2(30) | N | FK(Claim.ClaimId) | event_id | Parent claim |
| ContactId | VARCHAR2(30) | N | FK(Contact.ContactId) | n_contact_sk | Underlying contact |
| RoleCode | VARCHAR2(30) | N | | party_role_code | Claimant / Insured / Attorney / Vendor etc. |
| DisplayName | VARCHAR2(255) | Y | | party_name | Party display name |
| Email | VARCHAR2(120) | Y | | email | |
| Phone | VARCHAR2(40) | Y | | phone | |
| IsPrimary | VARCHAR2(5) | N | | is_primary | Primary party for role flag |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |

## Module: ClaimCenter — Activity
### Activity
- grain: one row per activity (diary/task on a claim or policy)
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| ActivityId | VARCHAR2(30) | N | PK | event_id | Activity public ID |
| ClaimId | VARCHAR2(30) | Y | FK(Claim.ClaimId) | related_event_id | Related claim, if any |
| PolicyPeriodId | VARCHAR2(30) | Y | FK(PolicyPeriod.PolicyPeriodId) | n_contract_period_sk | Related policy period, if any |
| ActivityPatternCode | VARCHAR2(30) | N | | event_type | Activity pattern code |
| Subject | VARCHAR2(255) | Y | | event_name | Activity subject |
| Status | VARCHAR2(20) | N | | event_stage | Open / Complete / Skipped |
| Priority | VARCHAR2(10) | Y | | priority | Low / Normal / High |
| AssignedUserId | VARCHAR2(30) | Y | | assigned_user_id | Assigned user public ID |
| DueDate | DATE | Y | | due_date | Activity due date |
| CloseDate | DATE | Y | | close_date | Completion date |
| CreatedDate | TIMESTAMP | N | | created_date | Activity creation time |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | REST payload last update |

## Module: ClaimCenter — Reserve
### ReserveLine
- grain: one row per reserve line (reserve set line on an exposure by category)
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| ReserveLineId | VARCHAR2(30) | N | PK | control_id | Reserve line public ID |
| ReserveSetId | VARCHAR2(30) | N | | control_group_id | Parent reserve set |
| ClaimId | VARCHAR2(30) | N | FK(Claim.ClaimId) | event_id | Parent claim |
| ExposureId | VARCHAR2(30) | Y | FK(Exposure.ExposureId) | event_line_id | Parent exposure, if any |
| ReserveCategory | VARCHAR2(30) | N | | control_type | Indemnity / ALAE / Recovery reserve |
| ReserveAmount | NUMBER(19,4) | N | | amount | Current reserve amount |
| PriorReserveAmount | NUMBER(19,4) | Y | | prior_amount | Prior reserve (for delta) |
| Currency | VARCHAR2(3) | N | | currency_code | ISO currency |
| SetDate | DATE | N | | effective_date | Date reserve set/changed |
| Status | VARCHAR2(20) | N | | control_status | Active / Closed / Reopened |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |

## Module: ClaimCenter — ClaimPayment
### ClaimPayment
- grain: one row per payment issued on a claim (check/EFT to a party)
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| ClaimPaymentId | VARCHAR2(30) | N | PK | event_id | Payment public ID |
| ClaimId | VARCHAR2(30) | N | FK(Claim.ClaimId) | related_event_id | Parent claim |
| ExposureId | VARCHAR2(30) | Y | FK(Exposure.ExposureId) | event_line_id | Paid exposure, if any |
| CheckId | VARCHAR2(30) | Y | FK(Check.CheckId) | payment_instrument_id | Issued check, if any |
| ClaimContactId | VARCHAR2(30) | N | FK(ClaimContact.ClaimContactId) | payee_party_sk | Payee |
| PaymentType | VARCHAR2(30) | N | | event_type | Indemnity / ALAE / Expense |
| PaymentAmount | NUMBER(19,4) | N | | amount | Payment amount |
| Currency | VARCHAR2(3) | N | | currency_code | ISO currency |
| IssueDate | DATE | N | | event_date | Payment issue date |
| Status | VARCHAR2(20) | N | | event_stage | Issued / Cleared / Voided / Reversed |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |

## Module: ClaimCenter — Recovery
### Recovery
- grain: one row per recovery (subrogation / salvage / deductible recovery) on a claim
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| RecoveryId | VARCHAR2(30) | N | PK | event_id | Recovery public ID |
| ClaimId | VARCHAR2(30) | N | FK(Claim.ClaimId) | related_event_id | Parent claim |
| ExposureId | VARCHAR2(30) | Y | FK(Exposure.ExposureId) | event_line_id | Related exposure, if any |
| RecoveryType | VARCHAR2(30) | N | | event_type | Subrogation / Salvage / Deductible |
| RecoveryCategory | VARCHAR2(30) | Y | | recovery_category | Indemnity / ALAE recovery |
| ExpectedAmount | NUMBER(19,4) | Y | | expected_amount | Expected recovery |
| RecoveredAmount | NUMBER(19,4) | Y | | amount | Amount actually recovered |
| Currency | VARCHAR2(3) | N | | currency_code | ISO currency |
| Status | VARCHAR2(20) | N | | event_stage | Open / Recovered / Written off |
| RecoveryDate | DATE | Y | | event_date | Date recovered |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |

## Module: ClaimCenter — Litigation
### Matter
- grain: one row per litigation matter on a claim
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MatterId | VARCHAR2(30) | N | PK | event_id | Matter public ID |
| ClaimId | VARCHAR2(30) | N | FK(Claim.ClaimId) | related_event_id | Parent claim |
| ExposureId | VARCHAR2(30) | Y | FK(Exposure.ExposureId) | event_line_id | Related exposure, if any |
| MatterName | VARCHAR2(255) | N | | event_name | Matter caption |
| MatterType | VARCHAR2(30) | Y | | event_type | Litigation / Arbitration / Mediation |
| CourtName | VARCHAR2(255) | Y | | venue | Court / forum |
| CaseNumber | VARCHAR2(60) | Y | | case_number | Court case number |
| Status | VARCHAR2(20) | N | | event_stage | Open / Settled / Dismissed / Closed |
| OpenDate | DATE | N | | event_date | Matter open date |
| CloseDate | DATE | Y | | close_date | Matter close date |
| DefenseCostAmount | NUMBER(19,4) | Y | | amount | Defense costs to date |
| Currency | VARCHAR2(3) | N | | currency_code | ISO currency |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |

## Module: ClaimCenter — ClaimNote
### Note
- grain: one row per note/diary entry attached to a claim
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| NoteId | VARCHAR2(30) | N | PK | event_id | Note public ID |
| ClaimId | VARCHAR2(30) | N | FK(Claim.ClaimId) | related_event_id | Parent claim |
| ActivityId | VARCHAR2(30) | Y | FK(Activity.ActivityId) | related_activity_id | Linked activity, if any |
| NoteTopic | VARCHAR2(60) | Y | | event_type | Note topic code |
| Subject | VARCHAR2(255) | Y | | event_name | Note subject |
| Body | VARCHAR2(4000) | Y | | description | Note text |
| AuthorUserId | VARCHAR2(30) | N | | author_user_id | Authoring user public ID |
| Confidential | VARCHAR2(5) | N | | is_confidential | Confidential flag |
| CreatedDate | TIMESTAMP | N | | created_date | |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |

## Module: REST API — Envelope
### REST_API_ENVELOPE
- grain: one row per REST API call/result set
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| RequestId | VARCHAR2(40) | N | PK | control_id | Client-generated request ID |
| Resource | VARCHAR2(100) | N | | resource_path | e.g. /claim/v1/claims |
| HttpMethod | VARCHAR2(10) | N | | http_method | GET / POST |
| StatusCode | NUMBER(5) | N | | status_code | HTTP response code |
| PageNumber | NUMBER(10) | Y | | page_number | Paginated result page |
| PageSize | NUMBER(5) | Y | | page_size | Requested page size |
| RecordCount | NUMBER(10) | Y | | row_count | Records in the page |
| RequestedAt | TIMESTAMP | N | | request_ts | Call timestamp |

## Module: REST API — Pagination
### REST_PAGINATION
- grain: one row per paginated result set cursor
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| CursorId | VARCHAR2(40) | N | PK | control_id | Pagination cursor token |
| Resource | VARCHAR2(100) | N | | resource_path | Paginated endpoint |
| PageNumber | NUMBER(10) | N | | page_number | Current page index |
| PageSize | NUMBER(5) | N | | page_size | Page size requested |
| TotalCount | NUMBER(10) | Y | | total_count | Total matching records, if returned |
| HasMore | VARCHAR2(5) | N | | has_more | More pages available flag |
| NextCursor | VARCHAR2(200) | Y | | next_cursor | Cursor for next page |
| LinkHeader | VARCHAR2(1000) | Y | | link_header | RFC 5988 Link header, if present |
| FetchedAt | TIMESTAMP | N | | request_ts | Page fetch timestamp |

## FSDM anchor summary
- fct_journal: (none)
- fct_gl_balance: (none)
- fct_event: Endorsement, Cancellation, BillingInvoice, Payment, Delinquency, Claim, Exposure, ClaimContact, Activity, ClaimPayment, Recovery, Matter, Note
- fct_position: PolicyPremium, Charge, Commission
- fsi_d_contract: Policy, PolicyPeriod, PolicyLine, Coverage, PolicyRisk, PolicyTerm, Renewal, PolicyContact, PolicyAddress, BillingAccount
- fsdm_d_control: PaymentPlan, PaymentInstrument, InvoiceStream, ReserveLine, REST_API_ENVELOPE, REST_PAGINATION
- dim_org_unit: (none)
- dim_product: (none — product code carried on Policy.ProductCode / PolicyPeriod.ProductCode)
- fsdm_d_disclosure: (none)
