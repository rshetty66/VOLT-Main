---
name: volt-agentic-finance
description: Design and size a VOLT agentic finance engagement. Use for CFO consulting offers, banking finance automation, account planning, addressable consulting spend, statement-of-work design, or finance managed services.
---

# VOLT Agentic Finance

Help the CFO select a finance problem, the account team identify the associated external consulting spend, and the controller decide whether an agent-assisted workflow is ready for a pilot. Return a delivery proposition and an evidence-backed commercial estimate for the same scope.

## Start with the decision

Capture the account or anonymized identifier, fiscal period, currency, finance sponsor, process owner, existing system, material exception, baseline measure and purchasing evidence. Record what is missing. If the client has supplied no spend, produce an unpriced offering and state which invoice, contract or budget evidence the buyer must supply. If asked for market-wide spend, request a representative account frame and comparable purchasing data before extrapolating.

Select a workstream from the [delivery catalogue](references/delivery-catalogue.md). A cross-practice engagement may use several specialists, but each unit of spend has one owner. The EY Service Catalogue, when supplied, can support a capability comparison. Its counts describe published services and tools and cannot establish spend, demand or a right to use EY products.

## Orchestrate the work

| Handoff | Agent or tool | Required output and human decision |
|---|---|---|
| Qualify | VOLT `transformation-diagnostician` with the finance process owner | Capture the business problem, baseline, evidence reference and acceptance criterion. Sponsor selects the use case. |
| Size | Procurement analyst using the estimator below | Produce eligible and contestable consulting spend reconciled to source references. Procurement confirms allocations, contracting restrictions and period. |
| Design | Workstream specialists in the delivery catalogue | Define inputs, deterministic calculations, model-assisted tasks, exception routes, system boundaries and accountable reviewers. Process owner agrees the pilot scope and acceptance tests. |
| Demonstrate | Workstream specialist and independent reviewer | Run approved extracts or synthetic examples through a read-only pilot. Provide expected versus observed results, unresolved exceptions, evidence links and KPI measurements. |
| Decide | CFO sponsor, controller or designated owner | Record release, rework or stop, rationale, open risks, owners and funding requested. Production posting, certification and publication require the client's authorized workflow. |

Pass the account, workstream, run ID, period, currency or measurement unit, evidence IDs and unresolved items to the next participant. Reuse prior outputs on retry. Quarantine source conflicts with an owner. The orchestrating assistant may perform multiple analytical roles if separate agents are unavailable; identify who performed each step and retain independent human approval.

## Calculate the client's addressable consulting spend

Start from invoice or contract **line items for the same account, fiscal year and currency**. Choose one measurement basis (e.g., paid invoices or planned budget) per run. Use source references to reconcile subtotals to procurement records. Exclude payroll, software licences, cloud consumption and pass-through charges unless an evidenced, separately identifiable external consulting component exists. On shared invoices, allocate using documented line items or an approved split, assign unique child references and reconcile their amounts to the parent. Omit the parent from the calculation once allocated.

For each in-scope line, establish the eligible share attributable to this offering, then the share of that eligible amount that is open to competition in the stated period. Obtain evidence for both shares. A locked incumbent commitment can be eligible and have zero contestable share. Represent an unknown amount or share with JSON `null`; only use zero for an evidenced zero. Record competing scenarios as separate estimates.

Use the following synthetic one-line example as the input contract. Give each record a unique `id` and `source_ref`. Allowed categories are `external_consulting` and `excluded`. Use decimal fractions between 0 and 1 for shares.

```json
{
  "account": "Synthetic bank",
  "currency": "CAD",
  "period": "FY2026",
  "records": [{
    "id": "L1", "source_ref": "SYN-AP-001-01",
    "workstream": "Close and reconciliation", "category": "external_consulting",
    "amount": 500000, "eligible_share": 0.8, "contestable_share": 0.5,
    "evidence": "Synthetic invoice for reconciliation support. Both shares are illustrative."
  }]
}
```

This single line yields CAD 500,000 gross, CAD 400,000 eligible and CAD 200,000 contestable. From the skill directory, run the separate multi-line demonstration file below. For an actual account, pass the authorized account JSON file in its place.

```sh
python scripts/estimate.py examples/account.json
```

The estimator writes JSON to standard output. Preserve its completeness indicators when presenting results. For each workstream, show gross external consulting, eligible spend and contestable spend, with source references and outstanding evidence. If any required input is missing, describe the affected total as a known subtotal. The offering's price, forecast sales, and client benefit each require separate evidence.

## Package the deal

| Commercial stage | What the client buys | Pricing basis and acceptance |
|---|---|---|
| Diagnostic | Process baseline, spending bridge by workstream, priority case and pilot scope | Fixed deliverables. Confirm the source coverage, named owner and measurable acceptance criteria before quoting. |
| Controlled pilot | One agreed process slice, tested agent handoffs, exceptions and side-by-side results | Milestone fee for accepted outputs. Client validates the test set, baseline, reconciliations and human review before expansion. |
| Implementation | System integration, controls, deployment, training and transition | Estimate role-days by work package using approved rates or quote defined milestones. Reconcile shared effort once. |
| Managed service | Recurring monitoring, exception triage, model review and service reporting | Price agreed transaction volumes or service tiers. Define the volume band, service level, escalation, retained client decisions and exit arrangements. |

Return a decision brief with the proposed buyer, process boundary, workstream, VOLT route, proof required, addressable and contestable spend, proposed fee basis, measurable client value and next decision. Tag evidence as actual, approved estimate, synthetic example or unknown. Set dates, prices, benefit targets and sales probabilities only where the user provides or explicitly requests assumptions.
