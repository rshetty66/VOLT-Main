---
disable-model-invocation: true
description: "VOLT workflow: Program Lifecycle Stage 2 — Select & Strategize. ERP/EPM vendor evaluation, AI opportunity roadmap, selection business case with TCO delta. (5 phases, 13 specialist agents)"
argument-hint: "[client situation, scope, platforms, and what the deliverable must answer]"
---

# VOLT workflow: Program Lifecycle Stage 2 — Select & Strategize

Vendor evaluation (Oracle vs SAP vs Workday vs D365 vs NetSuite for ERP; Oracle EPM vs OneStream vs Anaplan for EPM),
the AI opportunity roadmap for finance, and the selection business case. Part of the VOLT agentic program lifecycle
(`/volt:run-program-lifecycle`); runs standalone or as stage 2 of 8.

**Client request:** $ARGUMENTS

## 1. Intake

If the request above does not already answer these, ask them in one AskUserQuestion call before starting:

1. Delivery mode? Options: Brownfield (incumbent platform upgrade or migration); Greenfield (new selection); Hybrid.
2. Selection scope? Options: ERP only; EPM only; ERP + EPM; HCM included.
3. What is the primary objective? Options: Strategic assessment and recommendations; Detailed working document for the project team; Executive briefing for leadership; Technical analysis and design decisions.
4. Who is the target audience? Options: C-Suite / Board; Project Team; Client Stakeholders; Internal Review.

## 2. Deliverables and outcome KPIs

| Deliverable | Outcome KPI | How it is measured |
|---|---|---|
| Platform selection scorecard (ERP and/or EPM) | TCO delta | 5-year TCO per candidate vs incumbent or best alternative |
| Fit-gap coverage assessment | Fit-gap coverage % | % of requirements met by configuration with no customization |
| AI use-case portfolio and roadmap | Automation rate target | Quantified annual value and automation coverage per use case |
| Selection business case | TCO delta; payback period | Value case per the `volt:kpi-value-realization` skill |

Use the `volt:kpi-value-realization` skill for the value thesis and financial model. The scorecard weights must trace to
stage 1 findings; a criterion no assessment finding supports is dropped.

## 3. Run the phases

Run the phases **in order**. Within a phase, launch every listed agent **in parallel** (one message, several Task calls),
each with a self-contained brief: the client request, the intake answers, the delivery mode, the phase name and goal, and the outputs of
earlier phases. Keep each agent's returned deliverable; later phases build on it rather than repeating it.

| Phase | Name | Agents (Task `subagent_type`) |
|---|---|---|
| 1 | Maturity & Requirements | `volt:transformation-diagnostician`, `volt:solution-architect` |
| 2 | ERP Vendor Evaluation | `volt:oracle-gl-specialist`, `volt:sap-fico-specialist`, `volt:workday-financials-specialist`, `volt:dynamics365-specialist`, `volt:netsuite-specialist` |
| 3 | EPM Vendor Evaluation | `volt:oracle-pbcs-epbcs-lead`, `volt:onestream-specialist`, `volt:anaplan-specialist` |
| 4 | AI Opportunity Roadmap | `volt:si-data-analytics-lead`, `volt:si-finance-process-lead`, `volt:financial-modeling-agent`, `volt:apqc-researcher` |
| 5 | Selection Business Case | `volt:financial-modeling-agent`, `volt:fact-check-agent` |

Drop phases 2 or 3 when the intake scopes ERP-only or EPM-only, and note the drop in the deliverable.

## 4. Synthesise

Write the integrated stage deliverable yourself (as the `volt:rudra` orchestrator would): executive summary, findings by phase,
the selection recommendation with its TCO delta and fit-gap coverage, the AI roadmap, a recommendations table
(recommendation, owning workstream, priority, KPI it moves), key risks and assumptions, next steps into stage 3 (`/volt:run-lifecycle-design`).
Resolve disagreements between agents explicitly and attribute key points to the agent that raised them.

## 5. Verify before handing over

- Every figure is sourced (client input, a tool, or a cited benchmark) or labelled as an estimate.
- Scorecard weights trace to stage 1 findings; the TCO model states its assumptions.
- Each recommendation traces to a phase finding and names its outcome KPI.
- Gaps in the client data are listed, not papered over.

If the user wants a client-ready file, produce it with the document skills (docx, pptx, xlsx) from the
anthropic-agent-skills plugin.
