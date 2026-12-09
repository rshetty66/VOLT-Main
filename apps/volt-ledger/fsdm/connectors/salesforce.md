# Salesforce — full source schema reference
# connector: CONN-SALESFORCE | status: MOCK | pattern: API_PULL | direction: INBOUND | auth: OAuth2 Bulk API
# One file per application. Every module, every table, every column.
# NOTE: Salesforce is object-based; "tables" below are standard/platform objects extracted via
# the Bulk API v2 (CSV/JSON job results). All standard fields listed per object; custom fields
# follow the CustomObject__c pattern module. Banking CRM context: accounts = customer households,
# opportunities/orders/contracts = product sales & servicing events.

## Module: Accounts & Relationships — Account
### Account
- grain: one row per account (customer/prospect organization; bank customer master in CRM)
- fsdm_anchor: fsi_d_contract
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| Id | VARCHAR2(18) | N | PK | n_contract_sk | Salesforce record ID |
| IsDeleted | VARCHAR2(5) | N | | is_deleted | Soft delete flag |
| MasterRecordId | VARCHAR2(18) | Y | FK(Account.Id) | merge_master_id | Surviving record after merge |
| Name | VARCHAR2(255) | N | | contract_name | Account name |
| AccountNumber | VARCHAR2(40) | Y | | contract_number | External account/customer number |
| Site | VARCHAR2(80) | Y | | site_name | Location/site name |
| Type | VARCHAR2(40) | Y | | contract_type | Customer/Prospect/Partner etc. |
| ParentId | VARCHAR2(18) | Y | FK(Account.Id) | parent_contract_sk | Parent account (hierarchy) |
| BillingStreet | VARCHAR2(255) | Y | | billing_street | Billing address |
| BillingCity | VARCHAR2(40) | Y | | billing_city | |
| BillingState | VARCHAR2(80) | Y | | billing_state | |
| BillingPostalCode | VARCHAR2(20) | Y | | billing_postal_code | |
| BillingCountry | VARCHAR2(80) | Y | | billing_country | |
| BillingLatitude | NUMBER(10,7) | Y | | billing_latitude | Geocode |
| BillingLongitude | NUMBER(10,7) | Y | | billing_longitude | Geocode |
| BillingGeocodeAccuracy | VARCHAR2(40) | Y | | billing_geocode_accuracy | Geocode quality |
| ShippingStreet | VARCHAR2(255) | Y | | shipping_street | Shipping address |
| ShippingCity | VARCHAR2(40) | Y | | shipping_city | |
| ShippingState | VARCHAR2(80) | Y | | shipping_state | |
| ShippingPostalCode | VARCHAR2(20) | Y | | shipping_postal_code | |
| ShippingCountry | VARCHAR2(80) | Y | | shipping_country | |
| ShippingLatitude | NUMBER(10,7) | Y | | shipping_latitude | Geocode |
| ShippingLongitude | NUMBER(10,7) | Y | | shipping_longitude | Geocode |
| ShippingGeocodeAccuracy | VARCHAR2(40) | Y | | shipping_geocode_accuracy | Geocode quality |
| Phone | VARCHAR2(40) | Y | | phone | Main phone |
| Fax | VARCHAR2(40) | Y | | fax | |
| Website | VARCHAR2(255) | Y | | website | |
| PhotoUrl | VARCHAR2(255) | Y | | photo_url | Record photo URL |
| Industry | VARCHAR2(40) | Y | | industry | Industry picklist |
| AnnualRevenue | NUMBER(18,2) | Y | | annual_revenue | |
| NumberOfEmployees | NUMBER(9) | Y | | employee_count | |
| Ownership | VARCHAR2(40) | Y | | ownership | Ownership picklist |
| TickerSymbol | VARCHAR2(20) | Y | | ticker_symbol | |
| Description | VARCHAR2(4000) | Y | | description | Account description |
| Rating | VARCHAR2(40) | Y | | rating | Hot/Warm/Cold rating |
| Sic | VARCHAR2(20) | Y | | sic_code | SIC code |
| SicDesc | VARCHAR2(80) | Y | | sic_description | SIC description |
| DunsNumber | VARCHAR2(9) | Y | | duns_number | D-U-N-S number |
| YearStarted | VARCHAR2(6) | Y | | year_started | |
| NaicsCode | VARCHAR2(10) | Y | | naics_code | NAICS code |
| NaicsDesc | VARCHAR2(100) | Y | | naics_description | NAICS description |
| Jigsaw | VARCHAR2(20) | Y | | jigsaw_id | Data.com ID |
| CleanStatus | VARCHAR2(40) | Y | | clean_status | Data.com clean status |
| AccountSource | VARCHAR2(40) | Y | | lead_source | Origin of the account |
| CurrencyIsoCode | VARCHAR2(3) | Y | | currency_code | ISO currency (multi-currency orgs) |
| OwnerId | VARCHAR2(18) | N | FK(User.Id) | owner_user_sk | Account owner (banker) |
| IsPartner | VARCHAR2(5) | N | | is_partner | Partner flag |
| IsCustomerPortal | VARCHAR2(5) | N | | is_portal_customer | Community portal access |
| NumberofLocations__c | NUMBER(5) | Y | | location_count | Number of locations |
| LastActivityDate | DATE | Y | | last_activity_date | Last activity |
| LastViewedDate | TIMESTAMP | Y | | last_viewed_date | |
| LastReferencedDate | TIMESTAMP | Y | | last_referenced_date | |
| CreatedDate | TIMESTAMP | N | | created_date | |
| CreatedById | VARCHAR2(18) | N | FK(User.Id) | created_by_sk | |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |
| LastModifiedById | VARCHAR2(18) | N | FK(User.Id) | last_modified_by_sk | |
| SystemModstamp | TIMESTAMP | N | | system_modstamp | System mod stamp |

## Module: Accounts & Relationships — Contact
### Contact
- grain: one row per contact (person; bank customer / household member)
- fsdm_anchor: fsi_d_contract (party on the contract)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| Id | VARCHAR2(18) | N | PK | n_party_sk | Salesforce record ID |
| IsDeleted | VARCHAR2(5) | N | | is_deleted | Soft delete flag |
| MasterRecordId | VARCHAR2(18) | Y | FK(Contact.Id) | merge_master_id | Surviving record after merge |
| AccountId | VARCHAR2(18) | Y | FK(Account.Id) | n_contract_sk | Parent account |
| Salutation | VARCHAR2(40) | Y | | salutation | Mr./Ms. etc. |
| FirstName | VARCHAR2(40) | Y | | first_name | |
| LastName | VARCHAR2(80) | N | | last_name | |
| Name | VARCHAR2(121) | N | | full_name | Formula full name |
| OtherStreet | VARCHAR2(255) | Y | | other_street | Secondary address |
| OtherCity | VARCHAR2(40) | Y | | other_city | |
| OtherState | VARCHAR2(80) | Y | | other_state | |
| OtherPostalCode | VARCHAR2(20) | Y | | other_postal_code | |
| OtherCountry | VARCHAR2(80) | Y | | other_country | |
| MailingStreet | VARCHAR2(255) | Y | | mailing_street | Primary address |
| MailingCity | VARCHAR2(40) | Y | | mailing_city | |
| MailingState | VARCHAR2(80) | Y | | mailing_state | |
| MailingPostalCode | VARCHAR2(20) | Y | | mailing_postal_code | |
| MailingCountry | VARCHAR2(80) | Y | | mailing_country | |
| MailingLatitude | NUMBER(10,7) | Y | | mailing_latitude | Geocode |
| MailingLongitude | NUMBER(10,7) | Y | | mailing_longitude | Geocode |
| MailingGeocodeAccuracy | VARCHAR2(40) | Y | | mailing_geocode_accuracy | Geocode quality |
| Email | VARCHAR2(80) | Y | | email | |
| Phone | VARCHAR2(40) | Y | | phone | |
| Fax | VARCHAR2(40) | Y | | fax | |
| MobilePhone | VARCHAR2(40) | Y | | mobile_phone | |
| HomePhone | VARCHAR2(40) | Y | | home_phone | |
| OtherPhone | VARCHAR2(40) | Y | | other_phone | |
| AssistantPhone | VARCHAR2(40) | Y | | assistant_phone | |
| Title | VARCHAR2(128) | Y | | title | Job title |
| Department | VARCHAR2(80) | Y | | department | |
| Birthdate | DATE | Y | | birth_date | |
| LeadSource | VARCHAR2(40) | Y | | lead_source | Origin |
| HasOptedOutOfEmail | VARCHAR2(5) | N | | email_opt_out | Email opt-out |
| HasOptedOutOfFax | VARCHAR2(5) | N | | fax_opt_out | Fax opt-out |
| DoNotCall | VARCHAR2(5) | N | | do_not_call | Do-not-call flag |
| ReportsToId | VARCHAR2(18) | Y | FK(Contact.Id) | reports_to_sk | Manager contact |
| EmailBouncedReason | VARCHAR2(255) | Y | | email_bounce_reason | |
| EmailBouncedDate | TIMESTAMP | Y | | email_bounce_date | |
| PhotoUrl | VARCHAR2(255) | Y | | photo_url | |
| Description | VARCHAR2(4000) | Y | | description | |
| Jigsaw | VARCHAR2(20) | Y | | jigsaw_id | Data.com ID |
| CleanStatus | VARCHAR2(40) | Y | | clean_status | Data.com clean status |
| CurrencyIsoCode | VARCHAR2(3) | Y | | currency_code | ISO currency |
| OwnerId | VARCHAR2(18) | N | FK(User.Id) | owner_user_sk | Contact owner (banker) |
| LastActivityDate | DATE | Y | | last_activity_date | |
| LastCURequestDate | TIMESTAMP | Y | | last_cu_request_date | Last Data.com update request |
| LastCUUpdateDate | TIMESTAMP | Y | | last_cu_update_date | Last Data.com update |
| LastViewedDate | TIMESTAMP | Y | | last_viewed_date | |
| LastReferencedDate | TIMESTAMP | Y | | last_referenced_date | |
| CreatedDate | TIMESTAMP | N | | created_date | |
| CreatedById | VARCHAR2(18) | N | FK(User.Id) | created_by_sk | |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |
| LastModifiedById | VARCHAR2(18) | N | FK(User.Id) | last_modified_by_sk | |
| SystemModstamp | TIMESTAMP | N | | system_modstamp | |

## Module: Accounts & Relationships — AccountContactRelation
### AccountContactRelation
- grain: one row per account-contact role (many-to-many link with roles)
- fsdm_anchor: fsi_d_contract (party-role link on the contract)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| Id | VARCHAR2(18) | N | PK | n_relation_sk | Salesforce record ID |
| IsDeleted | VARCHAR2(5) | N | | is_deleted | Soft delete flag |
| AccountId | VARCHAR2(18) | N | FK(Account.Id) | n_contract_sk | Account side |
| ContactId | VARCHAR2(18) | N | FK(Contact.Id) | n_party_sk | Contact side |
| Roles | VARCHAR2(4000) | Y | | party_roles | Role picklist (Decision Maker etc.) |
| IsPrimary | VARCHAR2(5) | N | | is_primary | Primary contact flag |
| IsActive | VARCHAR2(5) | Y | | is_active | Active relation flag |
| StartDate | DATE | Y | | effective_date | Relation start |
| EndDate | DATE | Y | | expiration_date | Relation end |
| CurrencyIsoCode | VARCHAR2(3) | Y | | currency_code | ISO currency |
| CreatedDate | TIMESTAMP | N | | created_date | |
| CreatedById | VARCHAR2(18) | N | FK(User.Id) | created_by_sk | |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |
| LastModifiedById | VARCHAR2(18) | N | FK(User.Id) | last_modified_by_sk | |
| SystemModstamp | TIMESTAMP | N | | system_modstamp | |

## Module: Accounts & Relationships — Household (person accounts)
### Household
- grain: one row per household grouping (FSC/NPSP-style household over person accounts)
- fsdm_anchor: fsi_d_contract (household-level contract grouping)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| Id | VARCHAR2(18) | N | PK | n_contract_sk | Salesforce record ID |
| IsDeleted | VARCHAR2(5) | N | | is_deleted | Soft delete flag |
| Name | VARCHAR2(255) | N | | contract_name | Household name |
| PrimaryContactId | VARCHAR2(18) | Y | FK(Contact.Id) | n_primary_party_sk | Primary household member |
| BillingStreet | VARCHAR2(255) | Y | | billing_street | Household billing address |
| BillingCity | VARCHAR2(40) | Y | | billing_city | |
| BillingState | VARCHAR2(80) | Y | | billing_state | |
| BillingPostalCode | VARCHAR2(20) | Y | | billing_postal_code | |
| BillingCountry | VARCHAR2(80) | Y | | billing_country | |
| FormalGreeting | VARCHAR2(255) | Y | | formal_greeting | Salutation for mailings |
| InformalGreeting | VARCHAR2(255) | Y | | informal_greeting | Informal greeting |
| NumberOfMembers | NUMBER(5) | Y | | member_count | Member count (rollup) |
| CurrencyIsoCode | VARCHAR2(3) | Y | | currency_code | ISO currency |
| OwnerId | VARCHAR2(18) | N | FK(User.Id) | owner_user_sk | Household owner (banker) |
| Description | VARCHAR2(4000) | Y | | description | Household notes |
| LastActivityDate | DATE | Y | | last_activity_date | |
| CreatedDate | TIMESTAMP | N | | created_date | |
| CreatedById | VARCHAR2(18) | N | FK(User.Id) | created_by_sk | |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |
| LastModifiedById | VARCHAR2(18) | N | FK(User.Id) | last_modified_by_sk | |
| SystemModstamp | TIMESTAMP | N | | system_modstamp | |

## Module: Sales Pipeline — Lead
### Lead
- grain: one row per lead (prospective banking customer)
- fsdm_anchor: fct_event (unqualified pipeline event)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| Id | VARCHAR2(18) | N | PK | event_id | Salesforce record ID |
| IsDeleted | VARCHAR2(5) | N | | is_deleted | Soft delete flag |
| MasterRecordId | VARCHAR2(18) | Y | FK(Lead.Id) | merge_master_id | Surviving record after merge |
| IsConverted | VARCHAR2(5) | N | | is_converted | Converted flag |
| ConvertedDate | DATE | Y | | converted_date | Conversion date |
| ConvertedAccountId | VARCHAR2(18) | Y | FK(Account.Id) | n_contract_sk | Resulting account |
| ConvertedContactId | VARCHAR2(18) | Y | FK(Contact.Id) | converted_party_sk | Resulting contact |
| ConvertedOpportunityId | VARCHAR2(18) | Y | FK(Opportunity.Id) | converted_event_id | Resulting opportunity |
| Company | VARCHAR2(100) | N | | company_name | Company |
| Salutation | VARCHAR2(40) | Y | | salutation | |
| FirstName | VARCHAR2(40) | Y | | first_name | |
| LastName | VARCHAR2(80) | N | | last_name | |
| Name | VARCHAR2(121) | N | | full_name | Formula full name |
| Title | VARCHAR2(128) | Y | | title | Job title |
| Street | VARCHAR2(255) | Y | | street | Address |
| City | VARCHAR2(40) | Y | | city | |
| State | VARCHAR2(80) | Y | | state | |
| PostalCode | VARCHAR2(20) | Y | | postal_code | |
| Country | VARCHAR2(80) | Y | | country | |
| Latitude | NUMBER(10,7) | Y | | latitude | Geocode |
| Longitude | NUMBER(10,7) | Y | | longitude | Geocode |
| GeocodeAccuracy | VARCHAR2(40) | Y | | geocode_accuracy | |
| Address | VARCHAR2(255) | Y | | address_compound | Compound address |
| Phone | VARCHAR2(40) | Y | | phone | |
| MobilePhone | VARCHAR2(40) | Y | | mobile_phone | |
| Fax | VARCHAR2(40) | Y | | fax | |
| Email | VARCHAR2(80) | Y | | email | |
| Website | VARCHAR2(255) | Y | | website | |
| PhotoUrl | VARCHAR2(255) | Y | | photo_url | |
| Description | VARCHAR2(4000) | Y | | description | |
| LeadSource | VARCHAR2(40) | Y | | lead_source | Origin |
| Status | VARCHAR2(40) | N | | event_stage | Lead status (pipeline stage) |
| Industry | VARCHAR2(40) | Y | | industry | |
| AnnualRevenue | NUMBER(18,2) | Y | | annual_revenue | |
| NumberOfEmployees | NUMBER(9) | Y | | employee_count | |
| Rating | VARCHAR2(40) | Y | | rating | Hot/Warm/Cold |
| HasOptedOutOfEmail | VARCHAR2(5) | N | | email_opt_out | |
| HasOptedOutOfFax | VARCHAR2(5) | N | | fax_opt_out | |
| DoNotCall | VARCHAR2(5) | N | | do_not_call | |
| CurrencyIsoCode | VARCHAR2(3) | Y | | currency_code | ISO currency |
| Jigsaw | VARCHAR2(20) | Y | | jigsaw_id | Data.com ID |
| CleanStatus | VARCHAR2(40) | Y | | clean_status | Data.com clean status |
| CompanyDunsNumber | VARCHAR2(9) | Y | | duns_number | |
| OwnerId | VARCHAR2(18) | N | FK(User.Id) | owner_user_sk | Lead owner (banker) |
| LastActivityDate | DATE | Y | | event_date | Last activity |
| LastViewedDate | TIMESTAMP | Y | | last_viewed_date | |
| LastReferencedDate | TIMESTAMP | Y | | last_referenced_date | |
| CreatedDate | TIMESTAMP | N | | created_date | |
| CreatedById | VARCHAR2(18) | N | FK(User.Id) | created_by_sk | |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |
| LastModifiedById | VARCHAR2(18) | N | FK(User.Id) | last_modified_by_sk | |
| SystemModstamp | TIMESTAMP | N | | system_modstamp | |

## Module: Sales Pipeline — Campaign
### Campaign
- grain: one row per marketing campaign (bank product campaigns)
- fsdm_anchor: fct_event (campaign as marketing event driver)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| Id | VARCHAR2(18) | N | PK | event_id | Salesforce record ID |
| IsDeleted | VARCHAR2(5) | N | | is_deleted | Soft delete flag |
| Name | VARCHAR2(255) | N | | event_name | Campaign name |
| ParentId | VARCHAR2(18) | Y | FK(Campaign.Id) | parent_event_id | Parent campaign |
| Type | VARCHAR2(40) | Y | | event_type | Campaign type |
| Status | VARCHAR2(40) | Y | | event_stage | Campaign status |
| StartDate | DATE | Y | | start_date | |
| EndDate | DATE | Y | | end_date | |
| ExpectedRevenue | NUMBER(18,2) | Y | | expected_revenue | |
| BudgetedCost | NUMBER(18,2) | Y | | budgeted_cost | |
| ActualCost | NUMBER(18,2) | Y | | actual_cost | |
| ExpectedResponse | NUMBER(5,2) | Y | | expected_response_pct | |
| NumberSent | NUMBER(9) | Y | | number_sent | Invites sent |
| Description | VARCHAR2(4000) | Y | | description | |
| IsActive | VARCHAR2(5) | N | | is_active | Active flag |
| NumberOfContacts | NUMBER(9) | Y | | member_contact_count | Rollup |
| NumberOfResponses | NUMBER(9) | Y | | response_count | Rollup |
| NumberOfOpportunities | NUMBER(9) | Y | | opportunity_count | Rollup |
| NumberOfWonOpportunities | NUMBER(9) | Y | | won_opportunity_count | Rollup |
| NumberOfLeads | NUMBER(9) | Y | | lead_count | Rollup |
| NumberOfConvertedLeads | NUMBER(9) | Y | | converted_lead_count | Rollup |
| CurrencyIsoCode | VARCHAR2(3) | Y | | currency_code | ISO currency |
| OwnerId | VARCHAR2(18) | N | FK(User.Id) | owner_user_sk | Campaign owner |
| LastActivityDate | DATE | Y | | last_activity_date | |
| CreatedDate | TIMESTAMP | N | | created_date | |
| CreatedById | VARCHAR2(18) | N | FK(User.Id) | created_by_sk | |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |
| LastModifiedById | VARCHAR2(18) | N | FK(User.Id) | last_modified_by_sk | |
| SystemModstamp | TIMESTAMP | N | | system_modstamp | |

## Module: Sales Pipeline — CampaignMember
### CampaignMember
- grain: one row per campaign member (lead/contact attached to a campaign)
- fsdm_anchor: fct_event (campaign response event)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| Id | VARCHAR2(18) | N | PK | event_line_id | Salesforce record ID |
| IsDeleted | VARCHAR2(5) | N | | is_deleted | Soft delete flag |
| CampaignId | VARCHAR2(18) | N | FK(Campaign.Id) | n_campaign_sk | Parent campaign |
| LeadId | VARCHAR2(18) | Y | FK(Lead.Id) | n_lead_sk | Member lead |
| ContactId | VARCHAR2(18) | Y | FK(Contact.Id) | n_party_sk | Member contact |
| Status | VARCHAR2(40) | N | | event_stage | Member status |
| HasResponded | VARCHAR2(5) | N | | has_responded | Response flag |
| FirstRespondedDate | DATE | Y | | response_date | First response date |
| Salutation | VARCHAR2(40) | Y | | salutation | |
| Name | VARCHAR2(121) | Y | | member_name | Formula name |
| CurrencyIsoCode | VARCHAR2(3) | Y | | currency_code | ISO currency |
| CreatedDate | TIMESTAMP | N | | created_date | |
| CreatedById | VARCHAR2(18) | N | FK(User.Id) | created_by_sk | |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |
| LastModifiedById | VARCHAR2(18) | N | FK(User.Id) | last_modified_by_sk | |
| SystemModstamp | TIMESTAMP | N | | system_modstamp | |

## Module: Sales Pipeline — Opportunity
### Opportunity
- grain: one row per opportunity (product sale in pipeline)
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| Id | VARCHAR2(18) | N | PK | event_id | Salesforce record ID |
| IsDeleted | VARCHAR2(5) | N | | is_deleted | Soft delete flag |
| Name | VARCHAR2(120) | N | | event_name | Opportunity name |
| AccountId | VARCHAR2(18) | N | FK(Account.Id) | n_contract_sk | Related account |
| StageName | VARCHAR2(40) | N | | event_stage | Sales stage |
| Amount | NUMBER(18,2) | Y | | amount | Opportunity amount |
| CurrencyIsoCode | VARCHAR2(3) | Y | | currency_code | ISO currency |
| Probability | NUMBER(3) | Y | | probability | Win probability % |
| CloseDate | DATE | N | | event_date | Expected close date |
| Type | VARCHAR2(40) | Y | | event_type | New Business/Renewal etc. |
| NextStep | VARCHAR2(255) | Y | | next_step | Next action |
| LeadSource | VARCHAR2(40) | Y | | lead_source | Source |
| IsClosed | VARCHAR2(5) | N | | is_closed | Stage closed flag |
| IsWon | VARCHAR2(5) | N | | is_won | Stage won flag |
| ForecastCategory | VARCHAR2(40) | Y | | forecast_category | Forecast category |
| ForecastCategoryName | VARCHAR2(40) | Y | | forecast_category_name | |
| CampaignId | VARCHAR2(18) | Y | FK(Campaign.Id) | n_campaign_sk | Source campaign |
| Pricebook2Id | VARCHAR2(18) | Y | FK(Pricebook2.Id) | n_pricebook_sk | Pricebook |
| SyncedQuoteId | VARCHAR2(18) | Y | FK(Quote.Id) | synced_quote_id | Synced quote |
| LastStageChangeDate | TIMESTAMP | Y | | last_stage_change_date | |
| Description | VARCHAR2(4000) | Y | | description | |
| OwnerId | VARCHAR2(18) | N | FK(User.Id) | owner_user_sk | Opportunity owner |
| LastActivityDate | DATE | Y | | last_activity_date | |
| LastViewedDate | TIMESTAMP | Y | | last_viewed_date | |
| LastReferencedDate | TIMESTAMP | Y | | last_referenced_date | |
| CreatedDate | TIMESTAMP | N | | created_date | |
| CreatedById | VARCHAR2(18) | N | FK(User.Id) | created_by_sk | |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |
| LastModifiedById | VARCHAR2(18) | N | FK(User.Id) | last_modified_by_sk | |
| SystemModstamp | TIMESTAMP | N | | system_modstamp | |

## Module: Sales Pipeline — OpportunityLineItem
### OpportunityLineItem
- grain: one row per opportunity product line
- fsdm_anchor: fct_event (line-level pipeline event)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| Id | VARCHAR2(18) | N | PK | event_line_id | Salesforce record ID |
| IsDeleted | VARCHAR2(5) | N | | is_deleted | Soft delete flag |
| OpportunityId | VARCHAR2(18) | N | FK(Opportunity.Id) | n_event_sk | Parent opportunity |
| Product2Id | VARCHAR2(18) | Y | FK(Product2.Id) | n_product_sk | Product |
| PricebookEntryId | VARCHAR2(18) | Y | FK(PricebookEntry.Id) | n_pricebook_entry_sk | Pricebook entry |
| Name | VARCHAR2(120) | N | | line_name | Formula line name |
| ProductCode | VARCHAR2(255) | Y | | product_code | Product code |
| Quantity | NUMBER(16,4) | N | | quantity | Quantity |
| UnitPrice | NUMBER(18,2) | N | | unit_price | Unit price |
| ListPrice | NUMBER(18,2) | Y | | list_price | List price |
| TotalPrice | NUMBER(18,2) | Y | | amount | Line total |
| Discount | NUMBER(5,2) | Y | | discount_pct | Discount % |
| ServiceDate | DATE | Y | | event_date | Service start date |
| Description | VARCHAR2(4000) | Y | | description | Line description |
| SortOrder | NUMBER(9) | Y | | sort_order | Line sort order |
| CurrencyIsoCode | VARCHAR2(3) | Y | | currency_code | ISO currency |
| CreatedDate | TIMESTAMP | N | | created_date | |
| CreatedById | VARCHAR2(18) | N | FK(User.Id) | created_by_sk | |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |
| LastModifiedById | VARCHAR2(18) | N | FK(User.Id) | last_modified_by_sk | |
| SystemModstamp | TIMESTAMP | N | | system_modstamp | |

## Module: Sales Pipeline — Quote
### Quote
- grain: one row per quote (pricing proposal to a customer)
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| Id | VARCHAR2(18) | N | PK | event_id | Salesforce record ID |
| IsDeleted | VARCHAR2(5) | N | | is_deleted | Soft delete flag |
| Name | VARCHAR2(255) | N | | event_name | Quote name |
| QuoteNumber | VARCHAR2(30) | N | | event_number | Quote number |
| OpportunityId | VARCHAR2(18) | Y | FK(Opportunity.Id) | n_event_sk | Parent opportunity |
| AccountId | VARCHAR2(18) | Y | FK(Account.Id) | n_contract_sk | Quoted account |
| ContactId | VARCHAR2(18) | Y | FK(Contact.Id) | n_party_sk | Quoted contact |
| BillToContactId | VARCHAR2(18) | Y | FK(Contact.Id) | bill_to_party_sk | Bill-to contact |
| ShipToContactId | VARCHAR2(18) | Y | FK(Contact.Id) | ship_to_party_sk | Ship-to contact |
| Pricebook2Id | VARCHAR2(18) | Y | FK(Pricebook2.Id) | n_pricebook_sk | Pricebook |
| Status | VARCHAR2(40) | N | | event_stage | Draft/Accepted etc. |
| ExpirationDate | DATE | Y | | expiration_date | Quote expiry |
| Email | VARCHAR2(80) | Y | | email | |
| Phone | VARCHAR2(40) | Y | | phone | |
| Fax | VARCHAR2(40) | Y | | fax | |
| Description | VARCHAR2(4000) | Y | | description | |
| Subtotal | NUMBER(18,2) | Y | | subtotal | |
| Discount | NUMBER(5,2) | Y | | discount_pct | |
| GrandTotal | NUMBER(18,2) | Y | | total_amount | Grand total |
| TotalPrice | NUMBER(18,2) | Y | | amount | Total price |
| Tax | NUMBER(18,2) | Y | | tax_amount | Tax |
| ShippingHandling | NUMBER(18,2) | Y | | shipping_amount | Shipping/handling |
| BillingStreet | VARCHAR2(255) | Y | | billing_street | |
| BillingCity | VARCHAR2(40) | Y | | billing_city | |
| BillingState | VARCHAR2(80) | Y | | billing_state | |
| BillingPostalCode | VARCHAR2(20) | Y | | billing_postal_code | |
| BillingCountry | VARCHAR2(80) | Y | | billing_country | |
| ShippingStreet | VARCHAR2(255) | Y | | shipping_street | |
| ShippingCity | VARCHAR2(40) | Y | | shipping_city | |
| ShippingState | VARCHAR2(80) | Y | | shipping_state | |
| ShippingPostalCode | VARCHAR2(20) | Y | | shipping_postal_code | |
| ShippingCountry | VARCHAR2(80) | Y | | shipping_country | |
| CurrencyIsoCode | VARCHAR2(3) | Y | | currency_code | ISO currency |
| OwnerId | VARCHAR2(18) | N | FK(User.Id) | owner_user_sk | Quote owner |
| IsSyncing | VARCHAR2(5) | N | | is_syncing | Syncing with opportunity flag |
| LastActivityDate | DATE | Y | | last_activity_date | |
| CreatedDate | TIMESTAMP | N | | created_date | |
| CreatedById | VARCHAR2(18) | N | FK(User.Id) | created_by_sk | |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |
| LastModifiedById | VARCHAR2(18) | N | FK(User.Id) | last_modified_by_sk | |
| SystemModstamp | TIMESTAMP | N | | system_modstamp | |

## Module: Sales Pipeline — QuoteLineItem
### QuoteLineItem
- grain: one row per quote line (quoted product/pricing line)
- fsdm_anchor: fct_event (line-level quote event)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| Id | VARCHAR2(18) | N | PK | event_line_id | Salesforce record ID |
| IsDeleted | VARCHAR2(5) | N | | is_deleted | Soft delete flag |
| QuoteId | VARCHAR2(18) | N | FK(Quote.Id) | n_event_sk | Parent quote |
| Product2Id | VARCHAR2(18) | Y | FK(Product2.Id) | n_product_sk | Product |
| PricebookEntryId | VARCHAR2(18) | Y | FK(PricebookEntry.Id) | n_pricebook_entry_sk | Pricebook entry |
| LineNumber | VARCHAR2(10) | Y | | line_number | Line number |
| Quantity | NUMBER(16,4) | N | | quantity | Quantity |
| UnitPrice | NUMBER(18,2) | N | | unit_price | Quoted unit price |
| ListPrice | NUMBER(18,2) | Y | | list_price | List price |
| Discount | NUMBER(5,2) | Y | | discount_pct | Discount % |
| Subtotal | NUMBER(18,2) | Y | | subtotal | Line subtotal |
| TotalPrice | NUMBER(18,2) | Y | | amount | Line total |
| ServiceDate | DATE | Y | | event_date | Service date |
| Description | VARCHAR2(4000) | Y | | description | Line description |
| SortOrder | NUMBER(9) | Y | | sort_order | Sort order |
| CurrencyIsoCode | VARCHAR2(3) | Y | | currency_code | ISO currency |
| CreatedDate | TIMESTAMP | N | | created_date | |
| CreatedById | VARCHAR2(18) | N | FK(User.Id) | created_by_sk | |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |
| LastModifiedById | VARCHAR2(18) | N | FK(User.Id) | last_modified_by_sk | |
| SystemModstamp | TIMESTAMP | N | | system_modstamp | |

## Module: Sales Pipeline — Contract
### Contract
- grain: one row per contract (binding agreement with the customer)
- fsdm_anchor: fsi_d_contract
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| Id | VARCHAR2(18) | N | PK | n_contract_sk | Salesforce record ID |
| IsDeleted | VARCHAR2(5) | N | | is_deleted | Soft delete flag |
| ContractNumber | VARCHAR2(30) | N | | contract_number | Contract number |
| AccountId | VARCHAR2(18) | N | FK(Account.Id) | n_account_sk | Contracting account |
| CompanySignedId | VARCHAR2(18) | Y | FK(User.Id) | company_signed_by_sk | Bank signatory |
| CustomerSignedId | VARCHAR2(18) | Y | FK(Contact.Id) | customer_signed_by_sk | Customer signatory |
| ContractTerm | NUMBER(9) | Y | | term_months | Term in months |
| StartDate | DATE | N | | effective_date | Contract start |
| EndDate | DATE | Y | | expiration_date | Contract end |
| Status | VARCHAR2(40) | N | | contract_status | Draft/Activated/Expired etc. |
| StatusCode | VARCHAR2(40) | Y | | contract_status_code | Status code |
| ActivatedDate | TIMESTAMP | Y | | activated_date | Activation timestamp |
| ActivatedById | VARCHAR2(18) | Y | FK(User.Id) | activated_by_sk | Activated by |
| Pricebook2Id | VARCHAR2(18) | Y | FK(Pricebook2.Id) | n_pricebook_sk | Pricebook |
| OwnerId | VARCHAR2(18) | N | FK(User.Id) | owner_user_sk | Contract owner |
| OwnerExpirationDate | DATE | Y | | owner_expiration_date | Owner expiry |
| Description | VARCHAR2(4000) | Y | | description | Contract description |
| SpecialTerms | VARCHAR2(4000) | Y | | special_terms | Special terms |
| CurrencyIsoCode | VARCHAR2(3) | Y | | currency_code | ISO currency |
| LastActivityDate | DATE | Y | | last_activity_date | |
| CreatedDate | TIMESTAMP | N | | created_date | |
| CreatedById | VARCHAR2(18) | N | FK(User.Id) | created_by_sk | |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |
| LastModifiedById | VARCHAR2(18) | N | FK(User.Id) | last_modified_by_sk | |
| SystemModstamp | TIMESTAMP | N | | system_modstamp | |

## Module: Order Management — Order
### Order
- grain: one row per order header (activated sale / product booking)
- fsdm_anchor: fsi_d_contract (order/contract header)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| Id | VARCHAR2(18) | N | PK | n_contract_sk | Salesforce record ID |
| IsDeleted | VARCHAR2(5) | N | | is_deleted | Soft delete flag |
| OrderNumber | VARCHAR2(30) | N | | contract_number | Order number |
| AccountId | VARCHAR2(18) | N | FK(Account.Id) | n_account_sk | Ordering account |
| OpportunityId | VARCHAR2(18) | Y | FK(Opportunity.Id) | source_event_id | Source opportunity |
| QuoteId | VARCHAR2(18) | Y | FK(Quote.Id) | source_quote_id | Source quote |
| ContractId | VARCHAR2(18) | Y | FK(Contract.Id) | n_source_contract_sk | Source contract |
| Pricebook2Id | VARCHAR2(18) | Y | FK(Pricebook2.Id) | n_pricebook_sk | Pricebook |
| BillToContactId | VARCHAR2(18) | Y | FK(Contact.Id) | bill_to_party_sk | Bill-to contact |
| ShipToContactId | VARCHAR2(18) | Y | FK(Contact.Id) | ship_to_party_sk | Ship-to contact |
| Status | VARCHAR2(40) | N | | contract_status | Draft/Activated/etc. |
| StatusCode | VARCHAR2(40) | Y | | contract_status_code | Status code |
| EffectiveDate | DATE | N | | effective_date | Order effective date |
| EndDate | DATE | Y | | expiration_date | Order end date |
| TotalAmount | NUMBER(18,2) | Y | | total_amount | Order total |
| OrderReferenceNumber | VARCHAR2(80) | Y | | reference_number | External reference |
| PoNumber | VARCHAR2(80) | Y | | po_number | Purchase order number |
| Description | VARCHAR2(4000) | Y | | description | |
| CustomerSignedId | VARCHAR2(18) | Y | FK(User.Id) | customer_signed_by_sk | Customer signed by |
| CompanySignedId | VARCHAR2(18) | Y | FK(User.Id) | company_signed_by_sk | Company signed by |
| ActivatedDate | TIMESTAMP | Y | | activated_date | Activation timestamp |
| ActivatedById | VARCHAR2(18) | Y | FK(User.Id) | activated_by_sk | Activated by |
| BillingStreet | VARCHAR2(255) | Y | | billing_street | |
| BillingCity | VARCHAR2(40) | Y | | billing_city | |
| BillingState | VARCHAR2(80) | Y | | billing_state | |
| BillingPostalCode | VARCHAR2(20) | Y | | billing_postal_code | |
| BillingCountry | VARCHAR2(80) | Y | | billing_country | |
| ShippingStreet | VARCHAR2(255) | Y | | shipping_street | |
| ShippingCity | VARCHAR2(40) | Y | | shipping_city | |
| ShippingState | VARCHAR2(80) | Y | | shipping_state | |
| ShippingPostalCode | VARCHAR2(20) | Y | | shipping_postal_code | |
| ShippingCountry | VARCHAR2(80) | Y | | shipping_country | |
| CurrencyIsoCode | VARCHAR2(3) | Y | | currency_code | ISO currency |
| OwnerId | VARCHAR2(18) | N | FK(User.Id) | owner_user_sk | Order owner |
| LastActivityDate | DATE | Y | | last_activity_date | |
| CreatedDate | TIMESTAMP | N | | created_date | |
| CreatedById | VARCHAR2(18) | N | FK(User.Id) | created_by_sk | |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |
| LastModifiedById | VARCHAR2(18) | N | FK(User.Id) | last_modified_by_sk | |
| SystemModstamp | TIMESTAMP | N | | system_modstamp | |

## Module: Order Management — OrderItem
### OrderItem
- grain: one row per order line item (booked product line)
- fsdm_anchor: fct_event (line-level order event)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| Id | VARCHAR2(18) | N | PK | event_line_id | Salesforce record ID |
| IsDeleted | VARCHAR2(5) | N | | is_deleted | Soft delete flag |
| OrderId | VARCHAR2(18) | N | FK(Order.Id) | n_contract_sk | Parent order |
| Product2Id | VARCHAR2(18) | N | FK(Product2.Id) | n_product_sk | Ordered product |
| PricebookEntryId | VARCHAR2(18) | Y | FK(PricebookEntry.Id) | n_pricebook_entry_sk | Pricebook entry |
| Type | VARCHAR2(40) | Y | | line_type | Order item type |
| Quantity | NUMBER(16,4) | N | | quantity | Ordered quantity |
| UnitPrice | NUMBER(18,2) | N | | unit_price | Price per unit |
| ListPrice | NUMBER(18,2) | Y | | list_price | List price |
| TotalPrice | NUMBER(18,2) | N | | amount | Line total |
| ServiceDate | DATE | Y | | event_date | Service/fulfilment date |
| EndDate | DATE | Y | | expiration_date | Item end date |
| Description | VARCHAR2(4000) | Y | | description | Line description |
| CurrencyIsoCode | VARCHAR2(3) | Y | | currency_code | ISO currency |
| CreatedDate | TIMESTAMP | N | | created_date | |
| CreatedById | VARCHAR2(18) | N | FK(User.Id) | created_by_sk | |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |
| LastModifiedById | VARCHAR2(18) | N | FK(User.Id) | last_modified_by_sk | |
| SystemModstamp | TIMESTAMP | N | | system_modstamp | |

## Module: Service Cloud — Case
### Case
- grain: one row per case (customer service / complaint / inquiry)
- fsdm_anchor: fct_event (service event)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| Id | VARCHAR2(18) | N | PK | event_id | Salesforce record ID |
| IsDeleted | VARCHAR2(5) | N | | is_deleted | Soft delete flag |
| CaseNumber | VARCHAR2(30) | N | | event_number | Case number |
| AccountId | VARCHAR2(18) | Y | FK(Account.Id) | n_contract_sk | Related account |
| ContactId | VARCHAR2(18) | Y | FK(Contact.Id) | n_party_sk | Related contact |
| ParentId | VARCHAR2(18) | Y | FK(Case.Id) | parent_event_id | Parent case |
| SuppliedName | VARCHAR2(80) | Y | | supplied_name | Web-supplied name |
| SuppliedEmail | VARCHAR2(80) | Y | | supplied_email | Web-supplied email |
| SuppliedPhone | VARCHAR2(40) | Y | | supplied_phone | Web-supplied phone |
| SuppliedCompany | VARCHAR2(80) | Y | | supplied_company | Web-supplied company |
| Status | VARCHAR2(40) | N | | event_stage | New/Working/Escalated/Closed |
| Reason | VARCHAR2(40) | Y | | event_reason | Case reason |
| Origin | VARCHAR2(40) | Y | | event_origin | Phone/Email/Web etc. |
| Priority | VARCHAR2(40) | Y | | priority | High/Medium/Low |
| Type | VARCHAR2(40) | Y | | event_type | Case type |
| Subject | VARCHAR2(255) | Y | | event_name | Case subject |
| Description | VARCHAR2(4000) | Y | | description | Case description |
| IsClosed | VARCHAR2(5) | N | | is_closed | Closed flag |
| IsEscalated | VARCHAR2(5) | N | | is_escalated | Escalation flag |
| ClosedDate | TIMESTAMP | Y | | closed_date | Closure timestamp |
| ProductId | VARCHAR2(18) | Y | FK(Product2.Id) | n_product_sk | Related product |
| AssetId | VARCHAR2(18) | Y | | n_asset_sk | Related asset |
| EngineeringReqNumber__c | VARCHAR2(20) | Y | | engineering_req_no | Engineering request # |
| CurrencyIsoCode | VARCHAR2(3) | Y | | currency_code | ISO currency |
| OwnerId | VARCHAR2(18) | N | FK(User.Id) | owner_user_sk | Case owner (agent) |
| LastActivityDate | DATE | Y | | event_date | Last activity |
| LastViewedDate | TIMESTAMP | Y | | last_viewed_date | |
| LastReferencedDate | TIMESTAMP | Y | | last_referenced_date | |
| CreatedDate | TIMESTAMP | N | | created_date | |
| CreatedById | VARCHAR2(18) | N | FK(User.Id) | created_by_sk | |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |
| LastModifiedById | VARCHAR2(18) | N | FK(User.Id) | last_modified_by_sk | |
| SystemModstamp | TIMESTAMP | N | | system_modstamp | |

## Module: Service Cloud — CaseComment
### CaseComment
- grain: one row per comment on a case
- fsdm_anchor: fct_event (case comment event)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| Id | VARCHAR2(18) | N | PK | event_line_id | Salesforce record ID |
| IsDeleted | VARCHAR2(5) | N | | is_deleted | Soft delete flag |
| ParentId | VARCHAR2(18) | N | FK(Case.Id) | n_event_sk | Parent case |
| IsPublished | VARCHAR2(5) | N | | is_published | Visible to customer flag |
| CommentBody | CLOB | Y | | comment_body | Comment text |
| CreatedDate | TIMESTAMP | N | | created_date | |
| CreatedById | VARCHAR2(18) | N | FK(User.Id) | created_by_sk | |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |
| LastModifiedById | VARCHAR2(18) | N | FK(User.Id) | last_modified_by_sk | |

## Module: Activities — Task
### Task
- grain: one row per task (follow-up activity against any record)
- fsdm_anchor: fct_event (activity event)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| Id | VARCHAR2(18) | N | PK | event_id | Salesforce record ID |
| IsDeleted | VARCHAR2(5) | N | | is_deleted | Soft delete flag |
| WhoId | VARCHAR2(18) | Y | FK(Contact.Id/Lead.Id) | n_party_sk | Related person |
| WhatId | VARCHAR2(18) | Y | FK(Account.Id/Opportunity.Id/Case.Id/...) | n_contract_sk | Related object |
| Subject | VARCHAR2(255) | Y | | event_name | Task subject |
| Priority | VARCHAR2(40) | N | | priority | High/Normal/Low |
| Status | VARCHAR2(40) | N | | event_stage | Not Started/In Progress/Completed |
| IsClosed | VARCHAR2(5) | N | | is_closed | Closed flag |
| ActivityDate | DATE | Y | | event_date | Due date |
| Description | VARCHAR2(4000) | Y | | description | Notes |
| CallDurationInSeconds | NUMBER(9) | Y | | call_duration_sec | |
| CallType | VARCHAR2(40) | Y | | call_type | Inbound/Outbound |
| CallDisposition | VARCHAR2(255) | Y | | call_disposition | Call outcome |
| CallObject | VARCHAR2(255) | Y | | call_object | Call object ref |
| IsRecurrence | VARCHAR2(5) | N | | is_recurring | Recurring task flag |
| RecurrenceStartDateOnly | DATE | Y | | recurrence_start_date | |
| RecurrenceEndDateOnly | DATE | Y | | recurrence_end_date | |
| RecurrenceTimeZoneSidKey | VARCHAR2(40) | Y | | recurrence_tz | |
| RecurrenceType | VARCHAR2(40) | Y | | recurrence_type | |
| RecurrenceInterval | NUMBER(9) | Y | | recurrence_interval | |
| RecurrenceDayOfWeekMask | NUMBER(9) | Y | | recurrence_dow_mask | |
| RecurrenceDayOfMonth | NUMBER(2) | Y | | recurrence_dom | |
| RecurrenceInstance | VARCHAR2(40) | Y | | recurrence_instance | |
| RecurrenceMonthOfYear | VARCHAR2(40) | Y | | recurrence_month | |
| ReminderDateTime | TIMESTAMP | Y | | reminder_datetime | |
| IsReminderSet | VARCHAR2(5) | N | | is_reminder_set | Reminder flag |
| CurrencyIsoCode | VARCHAR2(3) | Y | | currency_code | ISO currency |
| OwnerId | VARCHAR2(18) | N | FK(User.Id) | owner_user_sk | Task owner |
| CreatedDate | TIMESTAMP | N | | created_date | |
| CreatedById | VARCHAR2(18) | N | FK(User.Id) | created_by_sk | |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |
| LastModifiedById | VARCHAR2(18) | N | FK(User.Id) | last_modified_by_sk | |
| SystemModstamp | TIMESTAMP | N | | system_modstamp | |

## Module: Activities — Event
### Event
- grain: one row per event (meeting/call scheduled against any record)
- fsdm_anchor: fct_event (calendar event)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| Id | VARCHAR2(18) | N | PK | event_id | Salesforce record ID |
| IsDeleted | VARCHAR2(5) | N | | is_deleted | Soft delete flag |
| Subject | VARCHAR2(255) | Y | | event_name | Event subject |
| Description | VARCHAR2(4000) | Y | | description | Notes |
| Location | VARCHAR2(255) | Y | | location | Location |
| ActivityDate | DATE | Y | | event_date | Activity date (legacy) |
| ActivityDateTime | TIMESTAMP | Y | | event_datetime | Activity datetime (legacy) |
| DurationInMinutes | NUMBER(9) | N | | duration_minutes | Duration |
| StartDateTime | TIMESTAMP | N | | start_datetime | Start |
| EndDateTime | TIMESTAMP | N | | end_datetime | End |
| IsAllDayEvent | VARCHAR2(5) | N | | is_all_day | All-day flag |
| IsPrivate | VARCHAR2(5) | N | | is_private | Private flag |
| ShowAs | VARCHAR2(40) | Y | | show_as | Busy/Free display |
| WhoId | VARCHAR2(18) | Y | FK(Contact.Id/Lead.Id) | n_party_sk | Related person |
| WhatId | VARCHAR2(18) | Y | FK(Account.Id/Opportunity.Id/Case.Id/...) | n_contract_sk | Related object |
| IsRecurrence | VARCHAR2(5) | N | | is_recurring | Recurring flag |
| RecurrenceStartDateOnly | DATE | Y | | recurrence_start_date | |
| RecurrenceEndDateOnly | DATE | Y | | recurrence_end_date | |
| RecurrenceTimeZoneSidKey | VARCHAR2(40) | Y | | recurrence_tz | |
| RecurrenceType | VARCHAR2(40) | Y | | recurrence_type | |
| RecurrenceInterval | NUMBER(9) | Y | | recurrence_interval | |
| RecurrenceDayOfWeekMask | NUMBER(9) | Y | | recurrence_dow_mask | |
| RecurrenceDayOfMonth | NUMBER(2) | Y | | recurrence_dom | |
| RecurrenceInstance | VARCHAR2(40) | Y | | recurrence_instance | |
| RecurrenceMonthOfYear | VARCHAR2(40) | Y | | recurrence_month | |
| IsArchived | VARCHAR2(5) | N | | is_archived | Archived flag |
| GroupEventType | VARCHAR2(40) | Y | | group_event_type | Group event type |
| IsChild | VARCHAR2(5) | N | | is_child | Child of series flag |
| CurrencyIsoCode | VARCHAR2(3) | Y | | currency_code | ISO currency |
| OwnerId | VARCHAR2(18) | N | FK(User.Id) | owner_user_sk | Event owner |
| CreatedDate | TIMESTAMP | N | | created_date | |
| CreatedById | VARCHAR2(18) | N | FK(User.Id) | created_by_sk | |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |
| LastModifiedById | VARCHAR2(18) | N | FK(User.Id) | last_modified_by_sk | |
| SystemModstamp | TIMESTAMP | N | | system_modstamp | |

## Module: Content — Note
### Note
- grain: one row per note attached to any record
- fsdm_anchor: fct_event (attached content artifact)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| Id | VARCHAR2(18) | N | PK | event_line_id | Salesforce record ID |
| IsDeleted | VARCHAR2(5) | N | | is_deleted | Soft delete flag |
| ParentId | VARCHAR2(18) | N | | n_parent_sk | Polymorphic parent (Account/Case/...) |
| Title | VARCHAR2(80) | Y | | event_name | Note title |
| Body | CLOB | Y | | note_body | Note text |
| IsPrivate | VARCHAR2(5) | N | | is_private | Private flag |
| OwnerId | VARCHAR2(18) | N | FK(User.Id) | owner_user_sk | Note owner |
| CreatedDate | TIMESTAMP | N | | created_date | |
| CreatedById | VARCHAR2(18) | N | FK(User.Id) | created_by_sk | |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |
| LastModifiedById | VARCHAR2(18) | N | FK(User.Id) | last_modified_by_sk | |

## Module: Content — Attachment
### Attachment
- grain: one row per file attachment on any record
- fsdm_anchor: fct_event (attached file artifact)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| Id | VARCHAR2(18) | N | PK | event_line_id | Salesforce record ID |
| IsDeleted | VARCHAR2(5) | N | | is_deleted | Soft delete flag |
| ParentId | VARCHAR2(18) | N | | n_parent_sk | Polymorphic parent |
| Name | VARCHAR2(255) | N | | file_name | File name |
| Description | VARCHAR2(500) | Y | | description | File description |
| ContentType | VARCHAR2(120) | Y | | content_type | MIME type |
| BodyLength | NUMBER(9) | Y | | file_size_bytes | Size in bytes |
| Body | BLOB | Y | | file_body | Binary content (extracted to object storage) |
| IsPrivate | VARCHAR2(5) | N | | is_private | Private flag |
| OwnerId | VARCHAR2(18) | N | FK(User.Id) | owner_user_sk | Attachment owner |
| CreatedDate | TIMESTAMP | N | | created_date | |
| CreatedById | VARCHAR2(18) | N | FK(User.Id) | created_by_sk | |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |
| LastModifiedById | VARCHAR2(18) | N | FK(User.Id) | last_modified_by_sk | |

## Module: Product & Pricing — Product2
### Product2
- grain: one row per product (bank product in catalog: deposit, loan, card)
- fsdm_anchor: dim_product
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| Id | VARCHAR2(18) | N | PK | n_product_sk | Salesforce record ID |
| IsDeleted | VARCHAR2(5) | N | | is_deleted | Soft delete flag |
| Name | VARCHAR2(255) | N | | product_name | Product name |
| ProductCode | VARCHAR2(255) | Y | | product_code | SKU / product code |
| Family | VARCHAR2(40) | Y | | product_family | Product family picklist |
| Description | VARCHAR2(4000) | Y | | description | Product description |
| IsActive | VARCHAR2(5) | N | | active_flag | Active flag |
| QuantityUnitOfMeasure | VARCHAR2(40) | Y | | uom | Unit of measure |
| StockKeepingUnit | VARCHAR2(80) | Y | | sku | SKU |
| ExternalId | VARCHAR2(100) | Y | | external_id | External system ID |
| ExternalDataSourceId | VARCHAR2(100) | Y | | external_source_id | External data source |
| DisplayUrl | VARCHAR2(255) | Y | | display_url | Product display URL |
| CurrencyIsoCode | VARCHAR2(3) | Y | | currency_code | ISO currency |
| OwnerId | VARCHAR2(18) | N | FK(User.Id) | owner_user_sk | Product owner |
| LastViewedDate | TIMESTAMP | Y | | last_viewed_date | |
| LastReferencedDate | TIMESTAMP | Y | | last_referenced_date | |
| CreatedDate | TIMESTAMP | N | | created_date | |
| CreatedById | VARCHAR2(18) | N | FK(User.Id) | created_by_sk | |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |
| LastModifiedById | VARCHAR2(18) | N | FK(User.Id) | last_modified_by_sk | |
| SystemModstamp | TIMESTAMP | N | | system_modstamp | |

## Module: Product & Pricing — Pricebook2
### Pricebook2
- grain: one row per pricebook (pricing book per segment/region)
- fsdm_anchor: dim_product (pricebook dimension)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| Id | VARCHAR2(18) | N | PK | n_pricebook_sk | Salesforce record ID |
| IsDeleted | VARCHAR2(5) | N | | is_deleted | Soft delete flag |
| Name | VARCHAR2(255) | N | | pricebook_name | Pricebook name |
| IsActive | VARCHAR2(5) | N | | active_flag | Active flag |
| IsArchived | VARCHAR2(5) | N | | is_archived | Archived flag |
| IsStandard | VARCHAR2(5) | N | | is_standard | Standard pricebook flag |
| Description | VARCHAR2(4000) | Y | | description | Pricebook description |
| CurrencyIsoCode | VARCHAR2(3) | Y | | currency_code | ISO currency |
| OwnerId | VARCHAR2(18) | N | FK(User.Id) | owner_user_sk | Pricebook owner |
| LastViewedDate | TIMESTAMP | Y | | last_viewed_date | |
| LastReferencedDate | TIMESTAMP | Y | | last_referenced_date | |
| CreatedDate | TIMESTAMP | N | | created_date | |
| CreatedById | VARCHAR2(18) | N | FK(User.Id) | created_by_sk | |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |
| LastModifiedById | VARCHAR2(18) | N | FK(User.Id) | last_modified_by_sk | |
| SystemModstamp | TIMESTAMP | N | | system_modstamp | |

## Module: Product & Pricing — PricebookEntry
### PricebookEntry
- grain: one row per product price within a pricebook
- fsdm_anchor: dim_product (priced product entry)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| Id | VARCHAR2(18) | N | PK | n_pricebook_entry_sk | Salesforce record ID |
| IsDeleted | VARCHAR2(5) | N | | is_deleted | Soft delete flag |
| Name | VARCHAR2(255) | N | | entry_name | Entry name |
| Pricebook2Id | VARCHAR2(18) | N | FK(Pricebook2.Id) | n_pricebook_sk | Parent pricebook |
| Product2Id | VARCHAR2(18) | N | FK(Product2.Id) | n_product_sk | Priced product |
| ProductCode | VARCHAR2(255) | Y | | product_code | Product code |
| CurrencyIsoCode | VARCHAR2(3) | Y | | currency_code | ISO currency |
| UnitPrice | NUMBER(18,2) | N | | unit_price | Price per unit |
| ListPrice | NUMBER(18,2) | Y | | list_price | List price |
| UseStandardPrice | VARCHAR2(5) | N | | use_standard_price | Use standard price flag |
| IsActive | VARCHAR2(5) | N | | active_flag | Active flag |
| IsArchived | VARCHAR2(5) | N | | is_archived | Archived flag |
| CreatedDate | TIMESTAMP | N | | created_date | |
| CreatedById | VARCHAR2(18) | N | FK(User.Id) | created_by_sk | |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |
| LastModifiedById | VARCHAR2(18) | N | FK(User.Id) | last_modified_by_sk | |
| SystemModstamp | TIMESTAMP | N | | system_modstamp | |

## Module: Custom Objects — CustomObject__c pattern
### CustomObject__c
- grain: one row per record of any custom object (bank-specific extensions, e.g. FinancialAccount__c, BankProduct__c)
- fsdm_anchor: fsdm_d_control (governed via custom-metadata mapping; re-anchored per object in Silver)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| Id | VARCHAR2(18) | N | PK | n_custom_sk | Salesforce record ID |
| IsDeleted | VARCHAR2(5) | N | | is_deleted | Soft delete flag |
| Name | VARCHAR2(255) | N | | record_name | Autonomous name field |
| OwnerId | VARCHAR2(18) | N | FK(User.Id) | owner_user_sk | Record owner |
| CurrencyIsoCode | VARCHAR2(3) | Y | | currency_code | ISO currency |
| <CustomField>__c | varies | Y | | unmapped | Any custom field follows <Field>__c; type per metadata |
| CreatedDate | TIMESTAMP | N | | created_date | |
| CreatedById | VARCHAR2(18) | N | FK(User.Id) | created_by_sk | |
| LastModifiedDate | TIMESTAMP | N | | last_modified_date | |
| LastModifiedById | VARCHAR2(18) | N | FK(User.Id) | last_modified_by_sk | |
| SystemModstamp | TIMESTAMP | N | | system_modstamp | |

## Module: Platform & Audit — FieldHistoryArchive
### FieldHistoryArchive
- grain: one row per archived field-change event (audit of field edits on any object)
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| Id | VARCHAR2(18) | N | PK | control_id | Salesforce record ID |
| ParentId | VARCHAR2(18) | N | | n_parent_sk | Audited record |
| Field | VARCHAR2(80) | N | | field_name | Changed field |
| OldValue | VARCHAR2(4000) | Y | | old_value | Previous value |
| NewValue | VARCHAR2(4000) | Y | | new_value | New value |
| CreatedDate | TIMESTAMP | N | | change_date | Change timestamp |
| CreatedById | VARCHAR2(18) | N | FK(User.Id) | changed_by_sk | User who changed it |

## Module: Platform & Audit — SetupAuditTrail
### SetupAuditTrail
- grain: one row per admin setup change (org configuration audit)
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| Id | VARCHAR2(18) | N | PK | control_id | Salesforce record ID |
| Action | VARCHAR2(80) | N | | action | Admin action performed |
| Section | VARCHAR2(80) | Y | | section | Setup section touched |
| Display | VARCHAR2(4000) | Y | | display_text | Human-readable change |
| DelegateUser | VARCHAR2(80) | Y | | delegate_user | Acting delegate |
| ResponsibleNamespacePrefix | VARCHAR2(20) | Y | | namespace_prefix | Package namespace |
| CreatedDate | TIMESTAMP | N | | change_date | Change timestamp |
| CreatedById | VARCHAR2(18) | N | FK(User.Id) | changed_by_sk | Admin user |

## Module: Bulk API v2 — Job (BulkApi2Job)
### Job
- grain: one row per Bulk API v2 extract job (one per object query)
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| Id | VARCHAR2(18) | N | PK | control_id | Bulk API 2.0 job ID |
| Object | VARCHAR2(80) | N | | object_name | Extracted object (Account, Opportunity...) |
| Operation | VARCHAR2(20) | N | | operation | query / queryAll / ingest |
| JobState | VARCHAR2(20) | N | | job_state | JobComplete / Failed / Aborted / InProgress |
| State | VARCHAR2(20) | Y | | job_state_alt | Alias state field |
| NumberRecordsProcessed | NUMBER(10) | Y | | row_count | Rows processed |
| NumberRecordsFailed | NUMBER(10) | Y | | error_count | Failed rows |
| ApiVersion | NUMBER(6,2) | Y | | api_version | Bulk API version |
| ContentType | VARCHAR2(10) | N | | result_format | CSV / JSON |
| ConcurrencyMode | VARCHAR2(20) | Y | | concurrency_mode | Parallel / Serial |
| LineEnding | VARCHAR2(10) | Y | | line_ending | CRLF / LF |
| ColumnDelimiter | VARCHAR2(10) | Y | | column_delimiter | COMMA / TAB etc. |
| Query | CLOB | Y | | soql_query | SOQL issued |
| CreatedDate | TIMESTAMP | N | | created_date | Job creation time |
| CompletedDate | TIMESTAMP | Y | | completed_date | Job completion time |

## Module: Bulk API v2 — Batch (BulkApi2Batch)
### Batch
- grain: one row per batch within a Bulk API v2 job (chunk of records)
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| Id | VARCHAR2(18) | N | PK | control_id | Batch ID |
| JobId | VARCHAR2(18) | N | FK(Job.Id) | n_job_sk | Parent job |
| State | VARCHAR2(20) | N | | batch_state | Queued / InProgress / Completed / Failed |
| NumberRecordsProcessed | NUMBER(10) | Y | | row_count | Rows in batch |
| NumberRecordsFailed | NUMBER(10) | Y | | error_count | Failed rows in batch |
| ErrorMessage | VARCHAR2(4000) | Y | | error_message | Batch failure detail |
| CreatedDate | TIMESTAMP | N | | created_date | Batch creation time |
| ProcessedDate | TIMESTAMP | Y | | processed_date | Batch completion time |

## Module: Bulk API v2 — RecordResult (BulkApi2RecordResult)
### RecordResult
- grain: one row per record-level result line of a Bulk API v2 job (success or per-row error)
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| Id | VARCHAR2(18) | N | PK | control_id | Result row ID |
| JobId | VARCHAR2(18) | N | FK(Job.Id) | n_job_sk | Parent job |
| BatchId | VARCHAR2(18) | Y | FK(Batch.Id) | n_batch_sk | Parent batch |
| RecordId | VARCHAR2(18) | Y | | n_source_record_sk | Source record ID (on success) |
| Result | VARCHAR2(20) | N | | result | Success / Error |
| ErrorMessage | VARCHAR2(4000) | Y | | error_message | Per-row error detail |
| CreatedDate | TIMESTAMP | N | | created_date | Result timestamp |

## FSDM anchor summary
- fct_journal: (none)
- fct_gl_balance: (none)
- fct_event: Lead, Campaign, CampaignMember, Opportunity, OpportunityLineItem, Quote, QuoteLineItem, OrderItem, Case, CaseComment, Task, Event, Note, Attachment
- fct_position: (none)
- fsi_d_contract: Account, Contact, AccountContactRelation, Household, Contract, Order
- fsdm_d_control: CustomObject__c, FieldHistoryArchive, SetupAuditTrail, Job, Batch, RecordResult
- dim_org_unit: (none)
- dim_product: Product2, Pricebook2, PricebookEntry
- fsdm_d_disclosure: (none)
