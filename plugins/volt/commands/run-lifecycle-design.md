---
disable-model-invocation: true
description: "VOLT workflow: Program Lifecycle Stage 3 — Design. To-be processes, CoA/data model, integration and security architecture, platform-specific solution design. (4 phases, 10 specialist agents)"
argument-hint: "[client situation, scope, platforms, and what the deliverable must answer]"
---

# VOLT workflow: Program Lifecycle Stage 3 — Design

Target-state design: to-be process flows and operating model, CoA and data model, integration and security architecture,
and the platform-specific configuration blueprint. Brownfield designs migration-aware deltas; greenfield designs the
clean-core target state. Part of the VOLT agentic program lifecycle (`/volt:run-program-lifecycle`); runs standalone or
as stage 3 of 8.

**Client request:** $ARGUMENTS

## 1. Intake

If the request above does not already answer these, ask them in one AskUserQuestion call before starting:

1. Delivery mode? Options: Brownfield (delta design on the existing landscape); Greenfield (clean-core target state); Hybrid.
2. Platform scope? Options: Oracle; SAP; Workday; D365; NetSuite; OneStream/Anaplan; Multiple.
3. What is the primary objective? Options: Detailed working document for the project team; Technical analysis and design decisions; Executive briefing for leadership.
4. Who is the target audience? Options: C-Suite / Board; Project Team; Client Stakeholders; Internal Review.

## 2. Deliverables and outcome KPIs

| Deliverable | Outcome KPI | How it is measured |
|---|---|---|
| To-be process flows and operating model | Touch-time reduction; manual JE % | Process touch time and hands-offs vs current; % of journals that are manual |
| CoA and data model design | Close cycle time target; recon automation % | CoA and matching design that drive automated reconciliation coverage |
| Integration and security architecture | Automation rate; control coverage | % of interfaces automated; SoD and control coverage of the design |
| Platform-specific configuration blueprint | Config-vs-customization ratio | % of requirements met by configuration, no customization |

Use the `volt:kpi-value-realization` skill for KPI definitions and benchmarks. Every design decision states the KPI it
serves; a design element that moves no KPI and answers no requirement is challenged.

## 3. Run the phases

Run the phases **in order**. Within a phase, launch every listed agent **in parallel** (one message, several Task calls),
each with a self-contained brief: the client request, the intake answers, the delivery mode and platform, the phase name
and goal, and the outputs of earlier phases. Keep each agent's returned deliverable; later phases build on it rather than repeating it.

| Phase | Name | Agents (Task `subagent_type`) |
|---|---|---|
| 1 | Target Process & Operating Model | `volt:si-finance-process-lead`, `volt:si-functional-lead`, `volt:apqc-researcher` |
| 2 | Data & CoA Architecture | `volt:coa-designer`, `volt:si-data-architect`, `volt:accounting-policy-engine` |
| 3 | Integration & Security Architecture | `volt:si-integration-lead`, `volt:si-security-controls-lead` |
| 4 | Platform Solution Design | `volt:erp-solution-architect`, plus the platform leads the intake names — e.g. `volt:oracle-erp-configurator`, `volt:sap-fico-specialist`, `volt:workday-hcm-lead`, `volt:onestream-specialist` |

In phase 4, launch only the platform leads matching the intake scope; say so in the deliverable.

## 4. Synthesise

Write the integrated stage deliverable yourself (as the `volt:rudra` orchestrator would): executive summary, findings by phase,
the design decision log (decision, rationale, KPI it serves), a recommendations table (recommendation, owning workstream,
priority, KPI it moves), key risks and assumptions, next steps into stage 4 (`/volt:run-lifecycle-build`).
Resolve disagreements between agents explicitly and attribute key points to the agent that raised them.

## 5. Verify before handing over

- Every figure is sourced (client input, a tool, or a cited benchmark) or labelled as an estimate.
- Each design decision traces to a stage 1–2 finding or an explicit client requirement.
- Every deliverable states the KPI it moves and the measurement that will prove it in stages 4–5.
- Gaps in the client data are listed, not papered over.

If the user wants a client-ready file, produce it with the document skills (docx, pptx, xlsx) from the
anthropic-agent-skills plugin.
