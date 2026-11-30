# Finance workstreams, consulting spend and pilot evidence

These are proposed consulting packages using existing VOLT workflow and specialist names. For account planning, choose a primary buyer and map each procurement line to one workstream. Identify the relevant service family in the client's own contract. Suggested performance measures require a client baseline before any benefit can be claimed.

| Package / buyer | External consulting work to qualify | Existing VOLT route and proposed pilot handoff | Accepted evidence and outcome measure |
|---|---|---|---|
| Close and reconciliations / controller | Close redesign, reconciliation-rule configuration, exception management and close support | Use `/volt:run-close-optimization` (MC-FT-002). The `banking-loan-recon` skill compares servicing balances to ledger extracts. Route unmatched balances to the named owner, then submit the evidence pack to the controller. | Reconcile population counts and balances to source, retain unexplained differences and record reviewer sign-off. Measure time to clear exceptions, exception aging and close duration. |
| Accounting policy and event-to-GL / chief accountant | Policy interpretation, accounting rule inventory, chart-of-accounts mapping and accounting hub implementation | Route versioned policy and event attributes to `accounting-policy-engine`, then approved treatment to `accounting-hub-architect`. For a mortgage principal repayment, validate product, principal-versus-interest split, currency, entity and policy before proposing accounts. | Produce an event-to-policy-to-journal trace, debit/credit check, reversal and duplicate-event tests, and source-to-GL tie-out. Chief accountant approves the rule; authorized operators control posting. Track approved rule coverage and unmapped event rate. |
| FP&A and forecasting / head of FP&A | Planning model design, EPM configuration, driver redesign and forecast support | Use `budgeting-forecasting` and `variance-analysis-agent`; use `/volt:run-epm-specialty-planning` where the client's platform and scope fit (MC-FT-009). Tie actuals to the approved period, calculate scenarios and draft driver commentary. | FP&A owner confirms drivers, forecast version and assumptions. Measure forecast preparation time and forecast error using the agreed horizon, metric and actuals. |
| Controls and evidence / finance controls lead | Control redesign, testing support, remediation and evidence preparation | Engage `si-security-controls-lead` and `internal-audit-agent` as appropriate (MC-FT-008). Link control, risk, population, evidence and exceptions. Preserve audit independence and route management conclusions to the control owner. | Test an independently sampled population with known failures. Report missing evidence and disagreements. Measure evidence assembly time and reviewer-confirmed exception precision. |
| Management and financial reporting / head of reporting | Management pack redesign, reporting model implementation and narrative preparation | Use `consolidation-reporting-agent`, `reports-dashboards` and the `variance-commentary` skill. Bind commentary to approved figures, period, entity, variance threshold and source references. | Reporting owner checks tie-outs, investigates unexplained movements and approves distribution. Track time from approved close to pack, reviewer corrections and evidence coverage. |

## From a bank's spend line to a pilot

For loan reconciliation, procurement identifies the external work order and the period's invoice line for rules configuration or exception triage. Reconcile the eligible portion against its statement of work. Examine renewal terms or the approved sourcing plan to establish what procurement can competitively award within the year. Keep any embedded licence charges separate. If the contract establishes scope but provides no evidence of the contestable share, report the eligible amount and leave contestable spend unknown.

The controller then supplies a closed period's servicing and ledger extracts, reconciliation rules and previously adjudicated exceptions. The pilot compares matched balances, surfaces exceptions and builds a reviewer queue. Retire a process step or expand the pilot only after the controller evaluates observed performance against pre-agreed criteria. Record any freed staff time separately from fee reductions and cash savings.

## Integration boundary

VOLT's plugin exposes the workflow, skill and agent names above. The service codes refer to its `data/services.json` catalogue. For the accounting workstream, the repository also contains a deterministic trial-balance and chart-of-accounts engine in `apps/volt-ledger`; use its documented check and mapping procedures where the application is available. Carry the originating evidence ID and run ID between steps. Live ERP, EPM, procurement and close-system data access requires a client-specific connector or authorized export. The estimator reads a local JSON file. Confirm integration, data residency and access before pricing production delivery.

## Commercial decision record

| Field | What to capture |
|---|---|
| Account and buyer | Entity, decision authority, annual period, currency and evidence date |
| Spend and sourcing | Unique procurement reference, workstream, eligible and contestable shares, documentary basis, unknowns |
| Scope and delivery | Pilot boundary, source systems, approvals, specialist handoffs and release conditions |
| Economics | Known spend pool, separate proposed fee and build/run delivery cost, projected margin only when both are supported |
| Client outcome | Baseline metric, measurement method, owner and observed pilot result; separately identify forecast benefits |
| Next decision | Sponsor's instruction to proceed, request evidence, rework or close the opportunity |
