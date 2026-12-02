---
disable-model-invocation: true
description: "VOLT workflow: Program Lifecycle Stage 5 — Data & Cutover. Extraction and profiling, mapping, migration and reconciliation, cutover and go-live. Brownfield conversion or greenfield initial load. (4 phases, 10 specialist agents)"
argument-hint: "[client situation, scope, platforms, and what the deliverable must answer]"
---

# VOLT workflow: Program Lifecycle Stage 5 — Data & Cutover

Data migration and cutover. Brownfield: legacy extraction, transformation, parallel runs and cutover with rollback.
Greenfield: initial load and opening balances. Covers GL balances, current-year transactions, COA mapping and
reconciliation. Part of the VOLT agentic program lifecycle (`/volt:run-program-lifecycle`); runs standalone or as stage 5 of 8.

**Client request:** $ARGUMENTS

## 1. Intake

If the request above does not already answer these, ask them in one AskUserQuestion call before starting:

1. Delivery mode? Options: Brownfield (conversion from a legacy system — parallel runs and cutover); Greenfield (initial load and opening balances).
2. Platform scope? Options: Oracle; SAP; Workday; D365; NetSuite; OneStream/Anaplan; Multiple.
3. Data scope? Options: 2-year GL balances + current year; Balances only; Full transactional history.
4. What is the primary objective? Options: Detailed working document for the project team; Technical analysis and design decisions; Executive briefing for leadership.

## 2. Deliverables and outcome KPIs

| Deliverable | Outcome KPI | How it is measured |
|---|---|---|
| Migration runbook and source-to-target mappings | Data quality % | % of records passing profiling and validation rules per load |
| Migrated data and reconciliation certificates | Recon tie-out rate | % of accounts tied out within tolerance at T-1 |
| Cutover and go-live plan with rollback | Cutover duration | Non-productive days vs plan; rollback trigger points exercised |
| Parallel run results (brownfield) | Parallel variance % | Output variance between legacy and new platform during parallel runs |

Use the `volt:kpi-value-realization` skill for KPI definitions. Reconciliation certificates are the gate evidence for
go-live; an untied account is listed with its tolerance breach, not smoothed over.

## 3. Run the phases

Run the phases **in order**. Within a phase, launch every listed agent **in parallel** (one message, several Task calls),
each with a self-contained brief: the client request, the intake answers, the delivery mode and platform, the phase name
and goal, and the outputs of earlier phases. Keep each agent's returned deliverable; later phases build on it rather than repeating it.

| Phase | Name | Agents (Task `subagent_type`) |
|---|---|---|
| 1 | Extraction & Profiling | `volt:si-data-architect`, `volt:erp-data-loader` |
| 2 | Mapping & Transformation Rules | `volt:coa-designer`, `volt:accounting-policy-engine` |
| 3 | Migration, Reconciliation & Validation | `volt:erp-data-migration-lead`, `volt:erp-data-loader`, `volt:consolidation-reporting-agent`, `volt:erp-test-automation`, `volt:fact-check-agent` |
| 4 | Cutover & Go-Live | `volt:erp-cutover-go-live-lead`, `volt:si-integration-lead`, `volt:sap-basis-architect` |

## 4. Synthesise

Write the integrated stage deliverable yourself (as the `volt:rudra` orchestrator would): executive summary, findings by phase,
the migration dashboard (data quality %, tie-out rate, load counts), the cutover plan and go/no-go recommendation,
a recommendations table (recommendation, owning workstream, priority, KPI it moves), key risks and assumptions, next steps
into stage 6 (`/volt:run-lifecycle-adopt`). Resolve disagreements between agents explicitly and attribute key points to the
agent that raised them.

## 5. Verify before handing over

- Every figure is sourced (client input, a tool, or a cited benchmark) or labelled as an estimate.
- Every mapping traces to the stage 3 data model; every reconciliation certificate names its tolerance.
- The rollback path is written down and its triggers are testable.
- Gaps in the client data are listed, not papered over.

If the user wants a client-ready file, produce it with the document skills (docx, pptx, xlsx) from the
anthropic-agent-skills plugin.
