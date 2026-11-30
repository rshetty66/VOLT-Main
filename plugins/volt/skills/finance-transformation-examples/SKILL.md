---
name: finance-transformation-examples
description: Worked finance transformation examples for close, controllership and FP&A automation. Use when someone asks, in any words, for agentic or AI use cases in finance (variance commentary, manual journals, reconciliations, deck accuracy checks, night-of-close packs, forecasting), a current-state and future-state process map, improvement opportunities, a shared-service versus retained sourcing split, the source-to-report data flow, or a reference architecture for a reporting hub, allocations, model operations or LLMOps. Looks up the matching example with the finance_examples tool and reuses its structure for the new engagement.
---

# Finance transformation examples

## When to Use

The person is shaping finance automation or operating-model work: "which close tasks can agents take", "map the
current and future state of our variance process", "what should go to the shared service centre", "how does data get
from the product systems to the GL", "design the LLMOps platform for finance agents", or a deck or POV that needs
use cases, sourcing decisions or reference architectures. Also when a goal from `plan_finance_goal` lists examples.

## How It Works

1. Call `finance_examples` with plain words in `query`, or a `section` (use_cases, taxonomy, data_flow,
   architectures, templates). Then call it with the best match's `id` (UC-CC-1, UC-FPA-2, ARCH-1, T1) for the full
   example: problem, roles, current state, pain points, improvement opportunities, future state, what the human keeps,
   and the linked APQC PCF ids, inventory reports, VOLT agents and service offerings.
2. Copy the structure, not the words. Rewrite every step for the client: their roles, their systems as they named
   them, their volumes. Use the one-pager template (T1) and the swim-lane stages (T2).
3. Keep the agent pattern (T3): the agent ingests, extracts, validates, flags anomalies, drafts and consolidates; the
   human keeps judgement, approval, posting to the system of record, and control ownership. Say what is out of scope.
4. Screen each candidate with T4 before proposing it. Record a screened-out candidate as "AI may not be the most
   effective solution; no further actions", as in the functional transfers example.
5. For sourcing, apply T5 and the taxonomy: preparing, recording, reconciling and reporting can be sourced; policy,
   judgemental calculations, approvals and external relationships stay retained.
6. Cite PCF ids as the tool returns them (with APQC's notice), and point to the linked reports in `report_inventory`
   and the agents that can do the work. Use `service_catalogue` with gaps=true for agent coverage per use case.
7. Mark improvement opportunities as indicative and subject to a feasibility check. The examples are generic patterns:
   never present them, or their illustrative figures (about 40 hours a month of deck checks), as the client's facts.
   Confirm items the tool marks unverified. It is a built-in reference; do not search the knowledge base unless the
   person asks for it.

## Examples

- "Our controllers spend days consolidating variance commentary": `finance_examples` id UC-CC-1, then a one-pager with
  two agent solutions (package verification, commentary consolidation), PCF 9.1.3.5, flux and budget-versus-actual
  reports 33 and 96.
- "What in record to report can go offshore?": section taxonomy, then a shared-service versus retained table for
  record to report with PCF 9.3 ids and the sourcing rule.
- "Architecture for finance AI agents": ARCH-3 (LLMOps) with ARCH-2 (model operations) as the control pattern, drawn as
  an architecture block.
