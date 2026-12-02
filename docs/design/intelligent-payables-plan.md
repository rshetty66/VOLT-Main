# VOLT Intelligent Payables

Prototype design and six-week build plan · 2 December 2026

**Decision to demonstrate.** An AP analyst clears an invoice before its discount expires. Treasury can then see what paying early does to cash on each date, decide whether the discount covers funding cost, and trace the outcome to settlement. The controller can reconstruct who approved the invoice, why it was eligible and which bank transaction cleared it.

**Scope assumption.** One Canadian legal entity, CAD, synthetic suppliers, one simulated ERP and one simulated bank. Cover PO invoices, non-PO services, credit memos and payment returns. Use local simulation for the design review. The six-week estimate covers an integrated sandbox prototype and assumes timely access to an AP lead, controller, treasury lead, product designer and two engineers. Live banking, supplier onboarding and third-party financing require separate integration decisions.

## Wireframe walkthrough

Open the companion [interactive wireframe](Intelligent_Payables_Wireframe.html) in a browser. The selectors simulate roles. Reload to start a fresh session.

| Screen | Decision to try |
|---|---|
| Overview | Inspect the two holds. Open Maple Field Services to see why a signed change order matters for a CAD 600 price variance. |
| Invoice queue | As AP analyst, import the Lakeside sample. Open the invoice and check the 40 kits at CAD 230 against its PO and receipt. |
| Invoice review | Verify the match, switch to Business approver to approve, then back to AP analyst to simulate ERP posting. Inspect the Northern Office Supply duplicate to see a blocked item. |
| Cash planner | In a fresh session, compare paying Harbour today with also taking Boreal's discount. Read the cash balance, floor headroom and net benefit together. |
| Payment run | As Treasury preparer, prepare the preferred scenario. Switch to Payment approver to release and Reconciler to match the simulated statement. |
| Audit trail | Inspect the sequence, role and reference for each decision. Reloading clears this demonstration history. |

The wireframe has synthetic records, prepared evidence and a single payment date. Runtime AI, authenticated approvals, durable event history, a 13-week forecast, credit memos, returns and ERP/bank connectivity are deliverables in the build plan below.

## What the market evidence changes

| Documented capability | Design decision |
|---|---|
| Microsoft Business Central describes inbox capture, vendor identification, coding suggestions, PO matching and reviewed drafts. | Show an invoice alongside the evidence for each proposed value. Preserve corrections and require review for uncertain fields. [Microsoft Payables Agent FAQ](https://learn.microsoft.com/en-ca/dynamics365/business-central/faqs-payables-agent) |
| Oracle's 26D readiness material describes configurable match controls, exception paths, training across document formats and a payables close workspace. | Give each exception an owner, source, tolerance and next action. Prioritize by discount expiry, due date and close impact. Capture corrections for offline evaluation before promoting a new model. [Oracle 26D release description](https://docs.oracle.com/en/cloud/saas/readiness/erp/26d/fins26d/26D-fin-wn-f51289.htm) |
| SAP describes agents for payment exceptions, clearing recommendations and payables analytics, including DPO and forecast cash flows. | Connect the invoice to the cash forecast at receipt, update it at approval and replace it with an actual at settlement. [SAP Accounts Payable Assistant](https://www.sap.com/canada/use-cases/joule-assistant/accounts-payable-ai) |
| SAP Taulia describes switching between buyer cash and third-party funding for early payment. | Model contractual discounts using buyer cash first. Add dynamic supplier offers and funded early payment once eligibility, pricing and agreements are available. [SAP Taulia Flexible Funding](https://taulia.com/glossary/what-is-flexible-funding/) |

These sources document product direction and named capabilities. Local availability, implementation effort and achievable client benefits require validation.

## Operating model and workflow

| Stage and accountable role | Prototype behaviour | Evidence and cash consequence |
|---|---|---|
| Receive · AP analyst | Accept PDF/email fixture or structured invoice. Assign a stable ID, fingerprint the source and extract header and lines. Validate totals, currency, supplier and tax fields. | Retain original and field locations. Add a provisional outflow with an estimated date. |
| Validate · AP analyst and buyer | Match PO price, invoice quantity and goods receipt at line level. For services use contract or service acceptance. Route non-PO coding to the budget owner. Detect duplicates and link credit memos to the original item. | Show evidence and policy version. An invoice with a hold stays visible in the forecast and ineligible for release. |
| Resolve and authorize · business owner | Present variance, owner, proposed fix and expiry. Buyer records missing receipt, vendor-master team verifies changed banking details independently, delegated approver signs within limit. | Capture before/after values, actor and time. Reassess eligibility and discount window after each change. |
| Post · controller | Send an approved posting request to the simulated ERP. Accept one ERP document ID per entity and invoice version. Handle rejections and retries. | Create posted open item with due date, terms and outstanding net amount. Tie AP control balance to the subledger. |
| Schedule · treasury analyst | Compare contractual due date, earliest eligible discounted date and liquidity-preserving payment within terms. Reserve minimum liquidity and protect supplier commitments. | Show daily incremental cash, 13-week outflows, funding cost and net discount benefit. Save the scenario assumptions and proposal. |
| Pay · treasury approver | Review proposal independently. Recheck holds, cash and bank-master version at release. Simulate payment instruction, bank acceptance, rejection, settlement and supplier remittance. | Distinguish release from settlement. A rejected or returned payment creates an owned case and restores the obligation as appropriate. |
| Reconcile and close · financial control | Match bank statement to payment reference, amount and currency. Route partial, combined or unmatched lines for review. Tie ERP open items, payment clearing and GL. | Replace estimated outflow with actual bank value date. Retain the event trail and explain forecast variance. |

## Architecture for VOLT

| Component | Build decision |
|---|---|
| Workbench | Extend the React VOLT Console with AP queue, invoice evidence, treasury scenarios, payment release and close views. Use the existing AP specialist in plugins/volt/agents/accounts-payable.md for explanations. |
| Orchestration | Persist the invoice and payment state machines in a relational store. Separate receipt, posting, proposal, instruction and settlement IDs. Correlate them through an append-only event log. Every write checks the current state and version. |
| AI services | Use a document model for extraction, a retrieval step scoped to approved policies, and a language model for grounded exception summaries, coding suggestions and supplier-message drafts. Cite page/line or policy version, record model version, abstain when evidence is missing. Set thresholds from labelled validation data by field and document type. |
| Financial services | Compute matching tolerances, duplicate rules, eligibility, accounting and cash scenarios deterministically. ERP owns vendor master, open items and posting. Assess the existing VOLT Ledger posting components for a sandbox adapter. Use decimal currency precision. |
| Integration contracts | ERP reads supplier, PO line, receipt, terms and open balance. Posting request returns ERP ID or rejection. Treasury supplies opening cash, other forecast flows, liquidity floor and rate. Bank simulator consumes run IDs and returns acknowledgements and value-dated statement lines. Use event IDs and idempotency keys for all external writes. |
| Access and evidence | Enforce roles in the service. Separate bank-master maintenance, invoice approval, payment preparation and release. Treat document text as untrusted input. Restrict model tools to the current entity and case, redact sensitive fields and keep model suggestions separate from authorized decisions. |

### Accounting events for the sandbox

For the Boreal example, assume the PO receipt has already debited inventory and credited goods received/invoice received clearing for CAD 50,000. Keep tax out of this fixture so the demo isolates the cash decision. The controller owns account mapping and discount treatment for a real entity.

| Event | Illustrative ledger effect | Control or forecast effect |
|---|---|---|
| Invoice posted | Debit goods received/invoice received clearing 50,000. Credit trade AP 50,000. | ERP creates the open item. Forecast retains a single obligation. |
| Early-payment proposal approved | No entry. | Move the forecast obligation to December 2 at 49,000 and preserve the due-date baseline. |
| ERP records issued payment | Debit trade AP 50,000. Credit payment clearing 49,000 and purchase discount 1,000. | Link invoice and instruction. Track unpresented payments separately. |
| Bank debit settles | Debit payment clearing 49,000. Credit operating cash 49,000. | Reconcile statement reference, currency and amount. Replace scheduled outflow with actual. |
| Funding cost evaluated | CAD 161.10 is an estimated decision cost. | Recognize actual financing charges separately upon evidence. |

## Working-capital decision logic

**Wireframe example.** On December 2, Harbour Logistics is due CAD 24,000. Boreal Industrial is due CAD 50,000 on December 22 and offers 2% for payment today. Opening cash is CAD 150,000 and the floor is CAD 65,000. Paying only Harbour leaves CAD 126,000 today. Adding Boreal consumes CAD 49,000 more today and leaves CAD 77,000, with CAD 12,000 above the floor. The discount is CAD 1,000. Funding CAD 49,000 for 20 days at 6% on an actual/365 basis costs CAD 161.10, for CAD 838.90 net economic benefit before fees. On December 22 the due-date case pays Boreal CAD 50,000 and the early-payment case owes zero. This comparison assumes identical other flows and no fees.

1. Build the baseline from approved commitments plus expected unposted liabilities. Distinguish provisional, posted, scheduled and settled amounts using one obligation ID; account for credits and partial payments.
2. Forecast daily closing cash as opening cash plus receipts minus AP and other outflows. Display each week's minimum daily balance alongside weekly totals. A floor breach on any day disqualifies an early-payment proposal.
3. For eligible offers, maximize aggregate discount less incremental funding cost and fees, subject to the daily cash floor, settlement lead times, supplier commitments and due dates. When commitments conflict with the floor, escalate the funding gap with its date and amount.
4. Show temporary liquidity timing, realized discounts and operational capacity in separate benefit lines. Measure DPO as average trade AP divided by credit purchases times days in period, using consistent entities and periods. Disclose any COGS proxy. Track on-time payment alongside DPO.

## Delivery and acceptance

| Week | Owner and deliverable | Exit evidence |
|---|---|---|
| 1 · Define | Product owner, AP, controller and treasury agree tolerances, authorities, cash floor, scenario terms and baseline. Curate 200 synthetic labelled documents, including an unseen evaluation set stratified by path. | Signed workflow, baseline definitions and expected results for every critical control case. |
| 2 · Capture and match | Engineering and AP build ingestion, source evidence, duplicate checks, PO/receipt match and non-PO coding. | Compare field exact-match accuracy and exception precision/recall against held-out labels. Report sample size and errors by class. |
| 3 · Resolve and post | Controller and engineering build case ownership, delegated approval, ERP sandbox posting, rejection handling and open-item feed. | A held invoice cannot post or enter a run. A retry cannot create another liability. |
| 4 · Optimize cash | Treasury builds baseline, discount and liquidity scenarios, 13-week aggregation and a run proposal. | Results tie to an independent spreadsheet to the cent. Daily liquidity checks catch a midweek shortfall even when the week closes above the floor. |
| 5 · Settle and close | Treasury operations and controller add independent release, simulated acknowledgements, returns, reconciliation and clearing. | Replayed callbacks cannot double-settle. Every payment has a bank match or an owned break. Closing balances tie. |
| 6 · Prove | Business owners run role-based UAT, inspect failures, compare the baseline and review pilot economics. | Sign off on controls, model error distribution and economics. Select a business unit and read-only ERP data scope for a shadow pilot. |

### Pilot scorecard

| Measure | Calculation and proposed acceptance |
|---|---|
| Touchless processing | Eligible invoices reaching posted status without manual intervention / eligible received invoices. Publish exclusions and all-in rate. Set pilot target after baseline. |
| Approval speed | Median and 90th percentile of receipt-to-approval elapsed hours by PO and non-PO. Compare to baseline and show discount windows missed. |
| Discount capture | Realized discount / total contractually available discount. Report held, expired and cash-constrained opportunities separately. |
| Cash forecast accuracy | Sum of absolute weekly AP outflow errors / sum of actual weekly AP outflows at a fixed forecast horizon. Compare to a due-date-only baseline. |
| Supplier service | Invoices settled by contractual due date / invoices due. Segment critical suppliers and late reasons. |
| Control integrity | Zero unauthorized releases, held invoices paid, duplicate postings or duplicate settlements in the seeded critical cases. Every audit event carries actor, timestamp and source reference. |
| Economic value | Report realized discounts less marginal funding and fees. Translate observed handling minutes saved into capacity using volume and loaded labour rate. Book run-rate cost savings only when an accountable owner confirms a cost action. |

### Demo and go/no-go

Walk a clean PO invoice through approval, post it, compare two payment dates and reconcile the simulated settlement. Repeat with a missing receipt, a non-PO service, a duplicate, a credit memo, a bank change, a returned payment and a cash-floor breach. Validate that every stopped case has an owner and recovery path. Advance to a shadow pilot when AP, treasury and control owners reproduce the numbers independently and sign off on the critical cases.
