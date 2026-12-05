<!-- Exported from Databricks: SELECT ... FROM workspace.registry.evt_event_catalogue ORDER BY prd_id, stg_id, evt_id -->
<!-- Regenerate: python C:/Users/shett/.databricks/evt-list.py, or query the warehouse directly -->

# GSIB Registry - Transaction and Accounting Events (394)

Source: `workspace.registry.evt_event_catalogue` (Databricks Unity Catalog), ingested from
`docs/examples/GSIB_MASTER_Workbook_and_CSVs` by `databricks/20_run_pipeline.py`.

Format per event: **EVT-ID** [STG] transaction event -> accounting event.

## Digest by product

| Product | Events | Stage spread |
|---|---|---|
| PRD-01 Checking / Current Account | 44 | 01:2, 04:2, 05:29, 06:1, 07:8, 09:2 |
| PRD-02 Savings / Money Market | 11 | 01:1, 05:8, 09:2 |
| PRD-03 Term Deposit / GIC | 9 | 04:1, 05:3, 08:1, 09:4 |
| PRD-04 Credit Card | 36 | 01:1, 02:1, 03:1, 04:6, 05:10, 06:3, 07:9, 08:2, 09:3 |
| PRD-05 Residential Mortgage | 28 | 01:1, 02:2, 03:3, 04:1, 05:6, 06:3, 07:5, 08:2, 09:5 |
| PRD-06 HELOC / Home Equity | 9 | 03:1, 04:1, 05:4, 06:1, 07:1, 09:1 |
| PRD-07 Personal / Auto / Student Loan | 18 | 01:1, 02:1, 03:2, 05:3, 06:2, 07:5, 08:2, 09:2 |
| PRD-08 Retail Line of Credit | 7 | 02:1, 04:1, 05:3, 06:1, 09:1 |
| PRD-09 Wealth: Brokerage & Advisory | 16 | 01:1, 02:2, 03:1, 04:1, 05:8, 06:1, 07:1, 09:1 |
| PRD-10 Mutual Funds / ETFs / Retirement | 11 | 05:9, 08:1, 09:1 |
| PRD-11 Private Banking / Trust | 6 | 01:1, 04:1, 05:2, 07:1, 09:1 |
| PRD-12 Bancassurance & Safe Deposit | 6 | 04:1, 05:5 |
| PRD-13 Business Operating & Cash Mgmt | 20 | 01:1, 05:16, 07:2, 09:1 |
| PRD-14 Term Loan / CRE / Construction | 21 | 02:1, 03:3, 04:1, 05:4, 06:3, 07:4, 08:2, 09:3 |
| PRD-15 Revolver / ABL / Syndicated | 14 | 02:1, 04:2, 05:6, 06:1, 07:1, 08:1, 09:2 |
| PRD-16 Equipment Finance & Leasing | 7 | 03:1, 05:2, 06:2, 07:1, 09:1 |
| PRD-17 Factoring / Supply Chain Finance | 6 | 03:1, 04:1, 05:2, 07:1, 09:1 |
| PRD-18 Trade Finance | 14 | 03:3, 04:1, 05:5, 06:1, 07:2, 08:1, 09:1 |
| PRD-19 Merchant Acquiring & Corp Cards | 10 | 01:1, 02:1, 04:3, 05:4, 07:1 |
| PRD-20 Custody / Escrow / Corp Trust | 11 | 01:1, 02:1, 04:1, 05:7, 07:1 |
| PRD-21 FX | 9 | 03:2, 04:1, 05:1, 06:2, 08:2, 09:1 |
| PRD-22 Derivatives (IR/Credit/Equity/Cmdty) | 15 | 03:1, 04:1, 05:6, 06:2, 07:2, 09:3 |
| PRD-23 Fixed Income / Repo / Sec Finance | 20 | 02:1, 03:6, 05:5, 06:3, 07:1, 08:1, 09:3 |
| PRD-24 ECM / DCM / M&A / Prime Brokerage | 9 | 02:1, 03:2, 05:4, 06:1, 07:1 |
| PRD-25 Treasury / ALM | 20 | 03:4, 04:2, 05:5, 06:5, 09:3, 10:1 |
| PRD-26 Finance & Cross-product Events | 17 | 03:1, 05:4, 07:8, 09:1, 10:3 |
| **Total** | **394** | 10 lifecycle stages |

## Full catalogue
## PRD-01 Checking / Current Account
- **EVT-0001** [STG-01] Account opening & KYC -> Non-financial lifecycle event
- **EVT-0002** [STG-01] Customer due diligence / sanctions screen -> Non-financial lifecycle event
- **EVT-0003** [STG-04] Initial funding deposit -> Customer funds received (deposit)
- **EVT-0023** [STG-04] Payment clearing / scheme settlement -> Payment clearing / in-transit
- **EVT-0004** [STG-05] Cash deposit (branch/ATM) -> Customer funds received (deposit)
- **EVT-0005** [STG-05] Cheque deposit -> Customer funds received (deposit)
- **EVT-0006** [STG-05] Remote/mobile deposit -> Customer funds received (deposit)
- **EVT-0007** [STG-05] Direct deposit / payroll credit -> Customer funds received (deposit)
- **EVT-0008** [STG-05] Wire in (domestic/international) -> Customer funds received (deposit)
- **EVT-0009** [STG-05] ACH / EFT credit received -> Customer funds received (deposit)
- **EVT-0010** [STG-05] Real-time payment received -> Customer funds received (deposit)
- **EVT-0011** [STG-05] P2P / e-Transfer received -> Customer funds received (deposit)
- **EVT-0012** [STG-05] Cash withdrawal (branch/ATM) -> Customer funds paid out
- **EVT-0013** [STG-05] Cheque presented and paid -> Customer funds paid out
- **EVT-0014** [STG-05] Debit card purchase -> Customer funds paid out
- **EVT-0015** [STG-05] Debit card refund -> Customer funds received (deposit)
- **EVT-0016** [STG-05] ACH / pre-authorised debit -> Customer funds paid out
- **EVT-0017** [STG-05] Wire out (domestic/international) -> Customer funds paid out
- **EVT-0018** [STG-05] Real-time payment sent -> Customer funds paid out
- **EVT-0019** [STG-05] P2P / e-Transfer sent -> Customer funds paid out
- **EVT-0020** [STG-05] Bill payment -> Customer funds paid out
- **EVT-0021** [STG-05] Standing order executed -> Customer funds paid out
- **EVT-0022** [STG-05] Internal transfer between own accounts -> Internal transfer / reclass
- **EVT-0024** [STG-05] Cheque hold placed/released -> Non-financial lifecycle event
- **EVT-0025** [STG-05] Cheque stop payment -> Non-financial lifecycle event
- **EVT-0026** [STG-05] Stop payment fee -> Fee & commission revenue
- **EVT-0027** [STG-05] Overdraft usage -> Loan disbursement / funding
- **EVT-0028** [STG-05] Overdraft interest accrual -> Interest income accrual (EIR)
- **EVT-0030** [STG-05] Monthly maintenance fee -> Fee & commission revenue
- **EVT-0031** [STG-05] Fee waiver/reversal -> Fee waiver / reversal
- **EVT-0033** [STG-05] Interest paid on balance -> Interest paid / capitalised
- **EVT-0034** [STG-05] Interest accrual on deposits -> Interest expense accrual
- **EVT-0035** [STG-05] Withholding tax on interest -> Current & deferred tax / withholding
- **EVT-0039** [STG-06] Overdraft ECL / allowance -> ECL / CECL allowance build or release
- **EVT-0029** [STG-07] Overdraft/NSF fee -> Fee & commission revenue
- **EVT-0032** [STG-07] Returned item (NSF/ACH return) -> Correction / adjusting entry
- **EVT-0036** [STG-07] Garnishment / levy -> Customer funds paid out
- **EVT-0037** [STG-07] Fraud claim / provisional credit -> Operational / fraud loss
- **EVT-0038** [STG-07] Operational/fraud loss recognised -> Operational / fraud loss
- **EVT-0040** [STG-07] Overdraft charge-off -> Write-off
- **EVT-0041** [STG-07] Overdraft recovery -> Recovery after write-off
- **EVT-0044** [STG-07] Transaction correction -> Correction / adjusting entry
- **EVT-0042** [STG-09] Dormancy / unclaimed property -> Unclaimed property / dormancy
- **EVT-0043** [STG-09] Account closure -> Customer funds paid out

## PRD-02 Savings / Money Market
- **EVT-0045** [STG-01] Account opening -> Non-financial lifecycle event
- **EVT-0046** [STG-05] Deposit -> Customer funds received (deposit)
- **EVT-0047** [STG-05] Withdrawal -> Customer funds paid out
- **EVT-0048** [STG-05] Transfer in/out -> Internal transfer / reclass
- **EVT-0049** [STG-05] Interest accrual -> Interest expense accrual
- **EVT-0050** [STG-05] Interest capitalisation -> Interest paid / capitalised
- **EVT-0051** [STG-05] Rate change -> Non-financial lifecycle event
- **EVT-0052** [STG-05] Excess withdrawal / minimum balance fee -> Fee & commission revenue
- **EVT-0053** [STG-05] Withholding tax -> Current & deferred tax / withholding
- **EVT-0054** [STG-09] Dormancy -> Unclaimed property / dormancy
- **EVT-0055** [STG-09] Account closure -> Customer funds paid out

## PRD-03 Term Deposit / GIC
- **EVT-0056** [STG-04] Placement -> Customer funds received (deposit)
- **EVT-0057** [STG-05] Interest accrual -> Interest expense accrual
- **EVT-0058** [STG-05] Interest payout/capitalisation -> Interest paid / capitalised
- **EVT-0063** [STG-05] Lien/pledge as collateral -> Collateral posting / receipt
- **EVT-0059** [STG-08] Rollover/renewal -> Internal transfer / reclass
- **EVT-0060** [STG-09] Early redemption with penalty -> Customer funds paid out
- **EVT-0061** [STG-09] Penalty fee income -> Fee & commission revenue
- **EVT-0062** [STG-09] Maturity payout -> Customer funds paid out
- **EVT-0064** [STG-09] Estate settlement -> Customer funds paid out

## PRD-04 Credit Card
- **EVT-0065** [STG-01] Application & underwriting -> Non-financial lifecycle event
- **EVT-0068** [STG-02] Purchase authorisation -> Non-financial lifecycle event
- **EVT-0066** [STG-03] Card issuance / activation -> Non-financial lifecycle event
- **EVT-0069** [STG-04] Purchase posting -> Card purchase / cash advance posting
- **EVT-0070** [STG-04] Cash advance -> Card purchase / cash advance posting
- **EVT-0071** [STG-04] Balance transfer in -> Card purchase / cash advance posting
- **EVT-0072** [STG-04] Foreign transaction posting -> Card purchase / cash advance posting
- **EVT-0078** [STG-04] Interchange income -> Interchange / network fees
- **EVT-0079** [STG-04] Network / scheme fees -> Interchange / network fees
- **EVT-0067** [STG-05] Credit limit set / change -> Loan commitment / undrawn facility
- **EVT-0074** [STG-05] Foreign transaction fee -> Fee & commission revenue
- **EVT-0075** [STG-05] Annual fee -> Fee & commission revenue
- **EVT-0080** [STG-05] Interest accrual (purchase/cash APR) -> Interest income accrual (EIR)
- **EVT-0082** [STG-05] Statement cycle close -> Non-financial lifecycle event
- **EVT-0083** [STG-05] Payment received -> Loan repayment
- **EVT-0084** [STG-05] Autopay debit -> Loan repayment
- **EVT-0086** [STG-05] Rewards earned -> Rewards earn / redeem
- **EVT-0087** [STG-05] Rewards redeemed -> Rewards earn / redeem
- **EVT-0088** [STG-05] Merchant refund -> Loan repayment
- **EVT-0073** [STG-06] FX revaluation of foreign balances -> FX revaluation
- **EVT-0092** [STG-06] Allowance (ECL/CECL) build/release -> ECL / CECL allowance build or release
- **EVT-0093** [STG-06] Stage transfer / pool migration -> Stage transfer / SICR
- **EVT-0076** [STG-07] Late fee -> Fee & commission revenue
- **EVT-0077** [STG-07] Over-limit fee -> Fee & commission revenue
- **EVT-0081** [STG-07] Penalty APR interest -> Interest income accrual (EIR)
- **EVT-0085** [STG-07] Payment returned -> Correction / adjusting entry
- **EVT-0089** [STG-07] Chargeback / dispute -> Chargeback / dispute
- **EVT-0090** [STG-07] Fraud loss -> Operational / fraud loss
- **EVT-0094** [STG-07] Delinquency / non-accrual -> Credit-impaired / non-accrual
- **EVT-0096** [STG-07] Charge-off -> Write-off
- **EVT-0097** [STG-07] Recovery -> Recovery after write-off
- **EVT-0091** [STG-08] Promotional/instalment plan conversion -> Loan modification / restructure
- **EVT-0095** [STG-08] Hardship / settlement plan -> Loan modification / restructure
- **EVT-0098** [STG-09] Debt sale -> Loan sale / derecognition
- **EVT-0099** [STG-09] Securitisation of card receivables -> Securitisation / SPE consolidation
- **EVT-0100** [STG-09] Account closure -> Non-financial lifecycle event

## PRD-05 Residential Mortgage
- **EVT-0101** [STG-01] Application -> Non-financial lifecycle event
- **EVT-0102** [STG-02] Approval / commitment -> Loan commitment / undrawn facility
- **EVT-0103** [STG-02] Rate lock -> Loan commitment / undrawn facility
- **EVT-0104** [STG-03] Closing fees (appraisal, legal, title) -> Fee & commission revenue
- **EVT-0105** [STG-03] Funding at closing -> Loan origination / initial recognition
- **EVT-0106** [STG-03] Origination fee deferral -> Origination fee deferral/amortisation
- **EVT-0107** [STG-04] Disbursement -> Loan disbursement / funding
- **EVT-0108** [STG-05] Regular payment (P&I) -> Loan repayment
- **EVT-0109** [STG-05] Escrow collection -> Customer funds received (deposit)
- **EVT-0110** [STG-05] Escrow disbursement (tax/insurance) -> Customer funds paid out
- **EVT-0111** [STG-05] Interest accrual (EIR) -> Interest income accrual (EIR)
- **EVT-0112** [STG-05] Fee amortisation -> Origination fee deferral/amortisation
- **EVT-0114** [STG-05] Prepayment / lump sum -> Prepayment / early payoff
- **EVT-0116** [STG-06] Allowance (ECL/CECL) -> ECL / CECL allowance build or release
- **EVT-0117** [STG-06] Stage transfer -> Stage transfer / SICR
- **EVT-0124** [STG-06] Held-for-sale valuation -> Held for sale valuation
- **EVT-0115** [STG-07] Late fee -> Fee & commission revenue
- **EVT-0118** [STG-07] Non-accrual / default -> Credit-impaired / non-accrual
- **EVT-0120** [STG-07] Foreclosure / REO -> Foreclosure / repossession / REO
- **EVT-0122** [STG-07] Write-off -> Write-off
- **EVT-0123** [STG-07] Recovery -> Recovery after write-off
- **EVT-0113** [STG-08] Rate reset / renewal -> Floating rate reset
- **EVT-0119** [STG-08] Forbearance / modification -> Loan modification / restructure
- **EVT-0121** [STG-09] REO sale -> Loan sale / derecognition
- **EVT-0125** [STG-09] Loan sale / securitisation -> Loan sale / derecognition
- **EVT-0126** [STG-09] SPE consolidation -> Securitisation / SPE consolidation
- **EVT-0127** [STG-09] Servicing right recognition -> Servicing right
- **EVT-0128** [STG-09] Payout in full / discharge -> Loan repayment

## PRD-06 HELOC / Home Equity
- **EVT-0129** [STG-03] Account opening -> Loan origination / initial recognition
- **EVT-0130** [STG-04] Draw -> Loan disbursement / funding
- **EVT-0131** [STG-05] Repayment -> Loan repayment
- **EVT-0132** [STG-05] Interest accrual -> Interest income accrual (EIR)
- **EVT-0133** [STG-05] Limit change / freeze -> Loan commitment / undrawn facility
- **EVT-0134** [STG-05] Annual fee -> Fee & commission revenue
- **EVT-0135** [STG-06] Allowance -> ECL / CECL allowance build or release
- **EVT-0136** [STG-07] Default / non-accrual -> Credit-impaired / non-accrual
- **EVT-0137** [STG-09] Closure -> Loan repayment

## PRD-07 Personal / Auto / Student Loan
- **EVT-0138** [STG-01] Application -> Non-financial lifecycle event
- **EVT-0139** [STG-02] Approval -> Loan commitment / undrawn facility
- **EVT-0140** [STG-03] Disbursement -> Loan origination / initial recognition
- **EVT-0141** [STG-03] Fee deferral -> Origination fee deferral/amortisation
- **EVT-0142** [STG-05] Scheduled payment -> Loan repayment
- **EVT-0143** [STG-05] Extra principal payment -> Loan repayment
- **EVT-0144** [STG-05] Interest accrual -> Interest income accrual (EIR)
- **EVT-0148** [STG-06] Allowance -> ECL / CECL allowance build or release
- **EVT-0149** [STG-06] Stage transfer -> Stage transfer / SICR
- **EVT-0147** [STG-07] Late fee -> Fee & commission revenue
- **EVT-0150** [STG-07] Non-accrual -> Credit-impaired / non-accrual
- **EVT-0151** [STG-07] Repossession -> Foreclosure / repossession / REO
- **EVT-0152** [STG-07] Write-off -> Write-off
- **EVT-0153** [STG-07] Recovery -> Recovery after write-off
- **EVT-0145** [STG-08] Payment deferral / holiday -> Loan modification / restructure
- **EVT-0146** [STG-08] Refinance -> Loan modification / restructure
- **EVT-0154** [STG-09] Payoff -> Prepayment / early payoff
- **EVT-0155** [STG-09] Loan sale -> Loan sale / derecognition

## PRD-08 Retail Line of Credit
- **EVT-0156** [STG-02] Facility approval -> Loan commitment / undrawn facility
- **EVT-0157** [STG-04] Draw -> Loan disbursement / funding
- **EVT-0158** [STG-05] Repayment -> Loan repayment
- **EVT-0159** [STG-05] Interest accrual -> Interest income accrual (EIR)
- **EVT-0160** [STG-05] Limit change -> Loan commitment / undrawn facility
- **EVT-0161** [STG-06] Allowance -> ECL / CECL allowance build or release
- **EVT-0162** [STG-09] Closure -> Loan repayment

## PRD-09 Wealth: Brokerage & Advisory
- **EVT-0163** [STG-01] Account opening -> Non-financial lifecycle event
- **EVT-0165** [STG-02] Buy order trade capture -> Non-financial lifecycle event
- **EVT-0166** [STG-02] Sell order trade capture -> Non-financial lifecycle event
- **EVT-0167** [STG-03] Trade execution -> Trade-date / settlement-date accounting
- **EVT-0168** [STG-04] Trade settlement -> Payment clearing / in-transit
- **EVT-0164** [STG-05] Client cash deposit/withdrawal -> Customer funds received (deposit)
- **EVT-0169** [STG-05] Commission -> Commission / brokerage / advisory fee
- **EVT-0170** [STG-05] Advisory / AUM fee -> Commission / brokerage / advisory fee
- **EVT-0171** [STG-05] Dividend / interest received -> Coupon / dividend income
- **EVT-0172** [STG-05] Corporate action -> Custody / AUA / fiduciary
- **EVT-0173** [STG-05] Margin loan draw -> Margin / prime loan
- **EVT-0175** [STG-05] Securities transfer in/out -> Custody / AUA / fiduciary
- **EVT-0176** [STG-05] Withholding tax -> Current & deferred tax / withholding
- **EVT-0177** [STG-06] Firm inventory FV marking -> Fair value remeasurement P&L
- **EVT-0174** [STG-07] Margin call / liquidation -> Margin / prime loan
- **EVT-0178** [STG-09] Account closure -> Custody / AUA / fiduciary

## PRD-10 Mutual Funds / ETFs / Retirement Accounts
- **EVT-0179** [STG-05] Subscription -> Custody / AUA / fiduciary
- **EVT-0180** [STG-05] Redemption -> Custody / AUA / fiduciary
- **EVT-0181** [STG-05] Switch -> Custody / AUA / fiduciary
- **EVT-0182** [STG-05] Systematic investment plan -> Custody / AUA / fiduciary
- **EVT-0183** [STG-05] Distribution reinvestment -> Coupon / dividend income
- **EVT-0184** [STG-05] Trailer / service fee -> Commission / brokerage / advisory fee
- **EVT-0185** [STG-05] Retirement contribution -> Customer funds received (deposit)
- **EVT-0186** [STG-05] Retirement withdrawal & tax withholding -> Current & deferred tax / withholding
- **EVT-0188** [STG-05] Required minimum distribution -> Custody / AUA / fiduciary
- **EVT-0187** [STG-08] Plan conversion (RRSP-RRIF/Roth) -> Custody / AUA / fiduciary
- **EVT-0189** [STG-09] Beneficiary payout -> Customer funds paid out

## PRD-11 Private Banking / Trust
- **EVT-0190** [STG-01] Trust account set-up -> Non-financial lifecycle event
- **EVT-0193** [STG-04] Securities-backed loan draw -> Loan disbursement / funding
- **EVT-0191** [STG-05] Trust distribution -> Custody / AUA / fiduciary
- **EVT-0192** [STG-05] Fiduciary fee -> Commission / brokerage / advisory fee
- **EVT-0194** [STG-07] Lombard collateral call -> Margin / prime loan
- **EVT-0195** [STG-09] Estate settlement -> Customer funds paid out

## PRD-12 Bancassurance & Safe Deposit
- **EVT-0199** [STG-04] Bank draft / money order issued -> Customer funds received (deposit)
- **EVT-0196** [STG-05] Policy sale commission -> Insurance commission / premium
- **EVT-0197** [STG-05] Premium remittance -> Insurance commission / premium
- **EVT-0198** [STG-05] Safe deposit box rental -> Fee & commission revenue
- **EVT-0200** [STG-05] Draft / money order cashed -> Customer funds paid out
- **EVT-0201** [STG-05] Currency exchange (buy/sell) -> FX revaluation

## PRD-13 Business Operating & Cash Management
- **EVT-0202** [STG-01] Entity onboarding (UBO/KYC) -> Non-financial lifecycle event
- **EVT-0203** [STG-05] Deposit (cash/cheque/lockbox) -> Customer funds received (deposit)
- **EVT-0204** [STG-05] Merchant settlement credit -> Customer funds received (deposit)
- **EVT-0205** [STG-05] ACH / EFT batch origination -> Customer funds paid out
- **EVT-0206** [STG-05] Payroll file -> Customer funds paid out
- **EVT-0207** [STG-05] Wire in/out (SWIFT MX/MT) -> Payment clearing / in-transit
- **EVT-0208** [STG-05] Cross-border payment -> Payment clearing / in-transit
- **EVT-0209** [STG-05] Cheque issuance / positive pay -> Customer funds paid out
- **EVT-0210** [STG-05] Controlled disbursement funding -> Customer funds paid out
- **EVT-0211** [STG-05] Liquidity sweep (ZBA/target balance) -> Internal transfer / reclass
- **EVT-0212** [STG-05] Notional pooling netting -> Internal transfer / reclass
- **EVT-0213** [STG-05] Virtual account credit -> Customer funds received (deposit)
- **EVT-0214** [STG-05] Payment on behalf (POBO/COBO) -> Payment clearing / in-transit
- **EVT-0215** [STG-05] Account analysis fee -> Fee & commission revenue
- **EVT-0216** [STG-05] Earnings credit offset -> Fee waiver / reversal
- **EVT-0217** [STG-05] Interest accrual on balances -> Interest expense accrual
- **EVT-0218** [STG-05] Intraday overdraft -> Loan disbursement / funding
- **EVT-0219** [STG-07] Fraud alert hold -> Non-financial lifecycle event
- **EVT-0220** [STG-07] Reconciliation break -> Suspense / clearing / recon break
- **EVT-0221** [STG-09] Account closure -> Customer funds paid out

## PRD-14 Term Loan / CRE / Construction
- **EVT-0222** [STG-02] Credit approval -> Loan commitment / undrawn facility
- **EVT-0223** [STG-03] Documentation & collateral perfection -> Non-financial lifecycle event
- **EVT-0224** [STG-03] Commitment fee -> Origination fee deferral/amortisation
- **EVT-0225** [STG-03] Initial funding -> Loan origination / initial recognition
- **EVT-0226** [STG-04] Construction draw -> Loan disbursement / funding
- **EVT-0227** [STG-05] Scheduled P&I -> Loan repayment
- **EVT-0228** [STG-05] Interest accrual -> Interest income accrual (EIR)
- **EVT-0229** [STG-05] Interest reserve debit -> Interest income accrual (EIR)
- **EVT-0231** [STG-05] Covenant test -> Non-financial lifecycle event
- **EVT-0233** [STG-06] Risk rating migration -> Stage transfer / SICR
- **EVT-0234** [STG-06] Allowance -> ECL / CECL allowance build or release
- **EVT-0241** [STG-06] Loan HFS valuation -> Held for sale valuation
- **EVT-0235** [STG-07] Non-accrual -> Credit-impaired / non-accrual
- **EVT-0237** [STG-07] Collateral liquidation -> Foreclosure / repossession / REO
- **EVT-0238** [STG-07] Write-off -> Write-off
- **EVT-0239** [STG-07] Recovery -> Recovery after write-off
- **EVT-0232** [STG-08] Waiver / amendment -> Loan modification / restructure
- **EVT-0236** [STG-08] Restructure -> Loan modification / restructure
- **EVT-0230** [STG-09] Prepayment / penalty -> Prepayment / early payoff
- **EVT-0240** [STG-09] Syndication sell-down -> Loan sale / derecognition
- **EVT-0242** [STG-09] Payoff / release -> Loan repayment

## PRD-15 Revolver / ABL / Syndicated / Leveraged
- **EVT-0243** [STG-02] Facility closing -> Loan commitment / undrawn facility
- **EVT-0244** [STG-04] Drawdown -> Loan disbursement / funding
- **EVT-0250** [STG-04] Swingline draw -> Loan disbursement / funding
- **EVT-0245** [STG-05] Repayment -> Loan repayment
- **EVT-0246** [STG-05] Borrowing base update -> Non-financial lifecycle event
- **EVT-0247** [STG-05] Commitment/unused fee -> Origination fee deferral/amortisation
- **EVT-0248** [STG-05] Interest period roll (SOFR/CORRA/EURIBOR) -> Floating rate reset
- **EVT-0249** [STG-05] Agency fee -> Commission / brokerage / advisory fee
- **EVT-0252** [STG-05] PIK interest capitalisation -> Interest income accrual (EIR)
- **EVT-0254** [STG-06] Allowance -> ECL / CECL allowance build or release
- **EVT-0255** [STG-07] Default -> Credit-impaired / non-accrual
- **EVT-0251** [STG-08] Amend-and-extend -> Loan modification / restructure
- **EVT-0253** [STG-09] Assignment / loan trading -> Loan sale / derecognition
- **EVT-0256** [STG-09] Cancellation -> Loan commitment / undrawn facility

## PRD-16 Equipment Finance & Leasing
- **EVT-0257** [STG-03] Lease booking (lessor finance) -> Lessor finance/sales-type lease
- **EVT-0258** [STG-05] Operating lease rental & depreciation -> Lessor operating lease
- **EVT-0259** [STG-05] Lease payment received -> Loan repayment
- **EVT-0260** [STG-06] Residual value reassessment -> Fair value remeasurement P&L
- **EVT-0263** [STG-06] Impairment -> ECL / CECL allowance build or release
- **EVT-0262** [STG-07] Repossession / remarketing -> Foreclosure / repossession / REO
- **EVT-0261** [STG-09] Early buyout -> Prepayment / early payoff

## PRD-17 Factoring / Supply Chain Finance
- **EVT-0264** [STG-03] Invoice purchase / advance -> Loan origination / initial recognition
- **EVT-0268** [STG-04] Early payment (reverse factoring) -> Loan disbursement / funding
- **EVT-0265** [STG-05] Obligor collection -> Loan repayment
- **EVT-0267** [STG-05] Reserve release -> Loan disbursement / funding
- **EVT-0266** [STG-07] Dilution / credit note -> Correction / adjusting entry
- **EVT-0269** [STG-09] Buyer maturity payment -> Loan repayment

## PRD-18 Trade Finance
- **EVT-0270** [STG-03] LC issuance -> Guarantee / SBLC / LC issuance
- **EVT-0276** [STG-03] Bank guarantee issuance -> Guarantee / SBLC / LC issuance
- **EVT-0279** [STG-03] Forfaiting / discounting -> Loan origination / initial recognition
- **EVT-0278** [STG-04] Import/export loan -> Loan disbursement / funding
- **EVT-0272** [STG-05] LC confirmation/advising -> Guarantee / SBLC / LC issuance
- **EVT-0273** [STG-05] Document presentation / discrepancy -> Non-financial lifecycle event
- **EVT-0274** [STG-05] Payment under LC / acceptance -> Guarantee / LC drawdown
- **EVT-0280** [STG-05] Documentary collection -> Payment clearing / in-transit
- **EVT-0282** [STG-05] Trade fee & commission -> Fee & commission revenue
- **EVT-0283** [STG-06] ECL on off-BS exposure -> ECL / CECL allowance build or release
- **EVT-0275** [STG-07] Standby LC draw -> Guarantee / LC drawdown
- **EVT-0277** [STG-07] Guarantee call -> Guarantee / LC drawdown
- **EVT-0271** [STG-08] LC amendment -> Loan modification / restructure
- **EVT-0281** [STG-09] LC/guarantee expiry -> Guarantee / SBLC / LC issuance

## PRD-19 Merchant Acquiring & Corporate Cards
- **EVT-0284** [STG-01] Merchant onboarding -> Non-financial lifecycle event
- **EVT-0285** [STG-02] Authorisation -> Non-financial lifecycle event
- **EVT-0286** [STG-04] Capture / settlement -> Merchant acquiring settlement
- **EVT-0287** [STG-04] Merchant payout -> Merchant acquiring settlement
- **EVT-0291** [STG-04] Corporate card spend posting -> Card purchase / cash advance posting
- **EVT-0288** [STG-05] Interchange & scheme fees -> Interchange / network fees
- **EVT-0290** [STG-05] Rolling reserve hold/release -> Merchant acquiring settlement
- **EVT-0292** [STG-05] Corporate card statement & payment -> Loan repayment
- **EVT-0293** [STG-05] Rebate payout -> Rewards earn / redeem
- **EVT-0289** [STG-07] Chargeback -> Chargeback / dispute

## PRD-20 Custody / Escrow / Corporate Trust
- **EVT-0294** [STG-01] Custody account set-up -> Non-financial lifecycle event
- **EVT-0295** [STG-02] Trade instruction -> Non-financial lifecycle event
- **EVT-0296** [STG-04] DvP settlement -> Custody / AUA / fiduciary
- **EVT-0297** [STG-05] Income collection -> Coupon / dividend income
- **EVT-0298** [STG-05] Corporate action processing -> Custody / AUA / fiduciary
- **EVT-0299** [STG-05] Securities lending -> Repo / securities lending out
- **EVT-0300** [STG-05] Tax reclaim -> Current & deferred tax / withholding
- **EVT-0301** [STG-05] Safekeeping fee -> Commission / brokerage / advisory fee
- **EVT-0303** [STG-05] Escrow deposit / release -> Customer funds received (deposit)
- **EVT-0304** [STG-05] Paying agent distribution -> Customer funds paid out
- **EVT-0302** [STG-07] Settlement fail -> Suspense / clearing / recon break

## PRD-21 FX
- **EVT-0305** [STG-03] Spot trade -> Derivative initial recognition / Day-1
- **EVT-0306** [STG-03] Forward / NDF / swap trade -> Derivative initial recognition / Day-1
- **EVT-0310** [STG-04] Settlement -> Derivative settlement / VM
- **EVT-0307** [STG-05] FX option exercise / expiry -> Derivative settlement / VM
- **EVT-0308** [STG-06] MTM revaluation -> Derivative MTM & XVA
- **EVT-0313** [STG-06] FX revaluation of positions -> FX revaluation
- **EVT-0309** [STG-08] Rollover -> Derivative settlement / VM
- **EVT-0311** [STG-08] Cancellation / amendment -> Loan modification / restructure
- **EVT-0312** [STG-09] Netting / novation -> Derivative settlement / VM

## PRD-22 Interest Rate / Credit / Equity / Commodity Derivatives
- **EVT-0314** [STG-03] Swap / option execution -> Derivative initial recognition / Day-1
- **EVT-0320** [STG-04] CCP clearing / give-up -> Derivative settlement / VM
- **EVT-0315** [STG-05] Reset / fixing -> Derivative settlement / VM
- **EVT-0316** [STG-05] Periodic net settlement -> Derivative settlement / VM
- **EVT-0321** [STG-05] Initial margin posting -> Collateral posting / receipt
- **EVT-0322** [STG-05] Variation margin -> Collateral posting / receipt
- **EVT-0323** [STG-05] Collateral substitution -> Collateral posting / receipt
- **EVT-0327** [STG-05] Structured note coupon / autocall -> Coupon / dividend income
- **EVT-0317** [STG-06] MTM revaluation -> Derivative MTM & XVA
- **EVT-0318** [STG-06] CVA/DVA/FVA adjustment -> Derivative MTM & XVA
- **EVT-0325** [STG-07] Credit event / auction (CDS) -> Derivative settlement / VM
- **EVT-0328** [STG-07] Default close-out -> Derivative settlement / VM
- **EVT-0319** [STG-09] Novation / compression -> Derivative settlement / VM
- **EVT-0324** [STG-09] Early termination -> Derivative settlement / VM
- **EVT-0326** [STG-09] Option exercise / assignment / expiry -> Derivative settlement / VM

## PRD-23 Fixed Income / Repo / Securities Finance
- **EVT-0332** [STG-02] Trade-date capture -> Trade-date / settlement-date accounting
- **EVT-0329** [STG-03] Bond purchase (trading) -> Trading / FVTPL securities
- **EVT-0330** [STG-03] Bond purchase (AC/HTM) -> Debt security - amortised cost / HTM
- **EVT-0331** [STG-03] Bond purchase (FVOCI/AFS) -> Debt security - FVOCI / AFS
- **EVT-0333** [STG-03] New issue allocation -> Trading / FVTPL securities
- **EVT-0341** [STG-03] Repo open -> Repo / securities lending out
- **EVT-0343** [STG-03] Reverse repo open -> Reverse repo / borrow
- **EVT-0334** [STG-05] Coupon receipt -> Coupon / dividend income
- **EVT-0335** [STG-05] Premium/discount amortisation -> Interest income accrual (EIR)
- **EVT-0342** [STG-05] Repo interest accrual -> Interest expense accrual
- **EVT-0345** [STG-05] Securities lending / borrowing -> Repo / securities lending out
- **EVT-0346** [STG-05] Haircut / margin change -> Collateral posting / receipt
- **EVT-0336** [STG-06] FV remeasurement (trading) -> Fair value remeasurement P&L
- **EVT-0337** [STG-06] FV remeasurement (FVOCI/AFS) -> Fair value remeasurement OCI
- **EVT-0338** [STG-06] Allowance on AC/AFS debt -> ECL / CECL allowance build or release
- **EVT-0347** [STG-07] Fail / buy-in -> Suspense / clearing / recon break
- **EVT-0348** [STG-08] Reclassification of portfolio -> Debt security - amortised cost / HTM
- **EVT-0339** [STG-09] Sale / recycling -> Securities sale / recycling
- **EVT-0340** [STG-09] Redemption at maturity -> Securities sale / recycling
- **EVT-0344** [STG-09] Repo roll / close -> Repo / securities lending out

## PRD-24 ECM / DCM / M&A / Prime Brokerage
- **EVT-0349** [STG-02] Mandate / underwriting commitment -> Loan commitment / undrawn facility
- **EVT-0350** [STG-03] Bookbuilding & allocation -> Trading / FVTPL securities
- **EVT-0354** [STG-03] Bridge loan funding -> Loan origination / initial recognition
- **EVT-0352** [STG-05] Stabilisation / greenshoe -> Trading / FVTPL securities
- **EVT-0353** [STG-05] Underwriting / advisory fee -> Fee & commission revenue
- **EVT-0355** [STG-05] Prime client financing -> Margin / prime loan
- **EVT-0356** [STG-05] Stock borrow / loan -> Repo / securities lending out
- **EVT-0351** [STG-06] Underwritten position FV marking -> Fair value remeasurement P&L
- **EVT-0357** [STG-07] Client margin call -> Margin / prime loan

## PRD-25 Treasury / ALM
- **EVT-0358** [STG-03] Senior/Tier 2/covered bond issuance -> Debt issuance
- **EVT-0363** [STG-03] HQLA securities purchase -> Debt security - FVOCI / AFS
- **EVT-0365** [STG-03] Fair-value hedge designation -> Hedge designation
- **EVT-0367** [STG-03] Cash-flow hedge designation -> Hedge designation
- **EVT-0361** [STG-04] Interbank placement/borrowing -> Customer funds received (deposit)
- **EVT-0362** [STG-04] Central bank facility draw -> Repo / securities lending out
- **EVT-0359** [STG-05] Coupon accrual and payment -> Interest expense accrual
- **EVT-0373** [STG-05] Funds transfer pricing allocation -> Funds transfer pricing allocation
- **EVT-0374** [STG-05] Intercompany loan / transfer -> Intercompany & elimination
- **EVT-0376** [STG-05] Equity issuance / dividend -> Equity issuance / dividend
- **EVT-0377** [STG-05] Capital injection to subsidiary -> Intercompany & elimination
- **EVT-0366** [STG-06] Fair-value hedge adjustment -> Fair value hedge adjustment
- **EVT-0368** [STG-06] Cash-flow hedge reserve movement -> Cash flow hedge reserve
- **EVT-0369** [STG-06] Net investment hedge -> Net investment hedge / CTA
- **EVT-0371** [STG-06] FX revaluation of monetary items -> FX revaluation
- **EVT-0372** [STG-06] FX translation of foreign operations -> Translation (CTA)
- **EVT-0360** [STG-09] Debt buyback / redemption -> Debt buyback / redemption
- **EVT-0364** [STG-09] HQLA securities sale -> Securities sale / recycling
- **EVT-0370** [STG-09] Hedge de-designation -> Hedge designation
- **EVT-0375** [STG-10] Intercompany elimination -> Intercompany & elimination

## PRD-26 Finance & Cross-product Events
- **EVT-0384** [STG-03] Lessee lease recognition (premises) -> Lessee ROU & liability
- **EVT-0378** [STG-05] Accrual posting -> Accrual / reversal
- **EVT-0379** [STG-05] Accrual reversal -> Accrual / reversal
- **EVT-0385** [STG-05] Current / deferred tax -> Current & deferred tax / withholding
- **EVT-0389** [STG-05] KYC refresh -> Non-financial lifecycle event
- **EVT-0380** [STG-07] Suspense clearing -> Suspense / clearing / recon break
- **EVT-0381** [STG-07] Manual adjustment / correction -> Correction / adjusting entry
- **EVT-0382** [STG-07] Provision for litigation/conduct -> Provision / litigation
- **EVT-0383** [STG-07] Restructuring provision -> Provision / litigation
- **EVT-0386** [STG-07] Operational loss event -> Operational / fraud loss
- **EVT-0390** [STG-07] Sanctions hit -> Non-financial lifecycle event
- **EVT-0391** [STG-07] AML alert / SAR -> Non-financial lifecycle event
- **EVT-0392** [STG-07] Customer complaint -> Non-financial lifecycle event
- **EVT-0393** [STG-09] Death / bankruptcy notice -> Non-financial lifecycle event
- **EVT-0387** [STG-10] Period-end close journals -> Period-end close / consolidation journals
- **EVT-0388** [STG-10] Hyperinflation / policy alignment adjustments -> Period-end close / consolidation journals
- **EVT-0394** [STG-10] Regulatory report cut-off -> Non-financial lifecycle event
