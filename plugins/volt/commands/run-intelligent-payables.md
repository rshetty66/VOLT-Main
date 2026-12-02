---
disable-model-invocation: true
description: "VOLT workflow: Intelligent Payables. AP automation accelerator — invoice capture and match, exception resolution, posting, discount-vs-funding cash optimization, payment and reconciliation, pilot scorecard. (7 phases, 16 specialist agents)"
argument-hint: "[client situation, scope, platforms, and what the deliverable must answer]"
---

# VOLT workflow: Intelligent Payables

An AP automation accelerator that demonstrates the end-to-end payables decision: an AP analyst clears an invoice before
its discount expires, treasury sees what paying early does to cash on each date and whether the discount covers funding
cost, and the controller can reconstruct who approved what and why. Runs as an accelerator under the VOLT agentic
program lifecycle (`/volt:run-program-lifecycle`, typically stages 4–7) or standalone.

**Method source:** `docs/design/intelligent-payables-plan.md` in this repository (prototype design, operating model,
accounting events, working-capital decision logic and pilot scorecard) and its companion wireframe
`docs/design/Intelligent_Payables_Wireframe.html`. Follow that plan's roles, tolerances and exit evidence; do not
reinvent the decision logic.

**Client request:** $ARGUMENTS

## 1. Intake

If the request above does not already answer these, ask them in one AskUserQuestion call before starting:

1. Scope? Options: One legal entity, simulation only (per the plan's default); Multi-entity, simulation; Live ERP/bank pilot readiness.
2. Invoice types in scope? Options: PO invoices only; PO + non-PO services; PO + non-PO + credit memos and payment returns.
3. Discount programs? Options: Contractual early-payment discounts (buyer cash); Dynamic supplier offers; Third-party funded early payment.
4. What is the primary objective? Options: Executive briefing for leadership; Detailed working document for the project team; Technical analysis and design decisions.

## 2. Deliverables and outcome KPIs

The pilot scorecard in the method source defines each measure's calculation and proposed acceptance. Every deliverable
reports against it.

| Deliverable | Outcome KPI | How it is measured |
|---|---|---|
| Workbench workflow definition, tolerances and control matrix | Control integrity | Zero unauthorized releases, held invoices paid, duplicate postings or duplicate settlements in the seeded critical cases; every audit event carries actor, timestamp and source reference |
| Invoice capture and match evidence pack | Touchless processing; approval speed | Field exact-match accuracy and exception precision/recall vs held-out labels, with sample size and errors by class; receipt-to-approval elapsed hours (median and p90) vs baseline, with discount windows missed |
| Cash scenario model (13-week outflows, discount vs funding cost) | Discount capture; cash forecast accuracy | Realized discount / total contractually available discount, with held, expired and cash-constrained opportunities separate; weekly AP outflow error vs a due-date-only baseline at a fixed horizon |
| Payment run and reconciliation certificates | Control integrity; supplier service | Replayed callbacks cannot double-settle; every payment has a bank match or an owned break; invoices settled by contractual due date, critical suppliers segmented |
| Pilot scorecard and shadow-pilot recommendation | Economic value | Realized discounts less marginal funding and fees; handling minutes converted to capacity at volume and loaded labour rate, booked as run-rate savings only on a confirmed cost action |

Use the `volt:kpi-value-realization` skill for the value thesis. The working-capital decision logic, cash floor rule and
accounting events (clearing accounts, discount treatment, unpresented payments) come from the method source; keep tax out
of the sandbox fixture only where the plan says so, and let the controller own account mapping for a real entity.

## 3. Run the phases

Run the phases **in order**. Within a phase, launch every listed agent **in parallel** (one message, several Task calls),
each with a self-contained brief: the client request, the intake answers, the phase name and goal, and the outputs of
earlier phases. Keep each agent's returned deliverable; later phases build on it rather than repeating it.

| Phase | Name | Agents (Task `subagent_type`) |
|---|---|---|
| 1 | Receive & Capture | `volt:accounts-payable`, `volt:data-automation` |
| 2 | Validate & Match | `volt:accounts-payable`, `volt:contracts-renewals`, `volt:master-data-management` |
| 3 | Resolve & Authorize | `volt:accounts-payable`, `volt:vendor-management`, `volt:security-roles` |
| 4 | Post & Control | `volt:general-ledger`, `volt:internal-audit-agent`, `volt:erp-data-loader` |
| 5 | Schedule & Optimize Cash | `volt:treasury-management-agent`, `volt:financial-modeling-agent` |
| 6 | Pay & Reconcile | `volt:treasury-management-agent`, `volt:gl-capital-reconciliation`, `volt:period-close` |
| 7 | Prove & Pilot | `volt:fact-check-agent`, `volt:si-data-analytics-lead`, `volt:creative-designer` |

Respect the plan's separation of duties in every phase: bank-master maintenance, invoice approval, payment preparation
and release are distinct roles, and model suggestions stay separate from authorized decisions.

## 4. Synthesise

Write the integrated stage deliverable yourself (as the `volt:rudra` orchestrator would): executive summary, findings by phase,
the pilot scorecard (touchless processing, approval speed, discount capture, cash forecast accuracy, supplier service,
control integrity, economic value) with baseline and proposed acceptance per measure, a recommendations table
(recommendation, owning workstream, priority, KPI it moves), key risks and assumptions, and the go/no-go with the
business unit and read-only ERP data scope for a shadow pilot.
Resolve disagreements between agents explicitly and attribute key points to the agent that raised them.

## 5. Verify before handing over

- Every figure is sourced (client input, a tool, or a cited benchmark) or labelled as an estimate; scenario results tie
  to an independent spreadsheet to the cent.
- Every stopped case (missing receipt, non-PO service, duplicate, credit memo, bank change, returned payment, cash-floor
  breach) has an owner and a recovery path.
- Held invoices cannot post or enter a payment run; retries cannot create a second liability.
- Gaps in the client data are listed, not papered over.

If the user wants a client-ready file, produce it with the document skills (docx, pptx, xlsx) from the
anthropic-agent-skills plugin.
