---
disable-model-invocation: true
description: "VOLT workflow: Program Lifecycle Stage 4 — Build & Test. Configuration, test cycles, requirements traceability, readiness gate. (4 phases, 12 specialist agents)"
argument-hint: "[client situation, scope, platforms, and what the deliverable must answer]"
---

# VOLT workflow: Program Lifecycle Stage 4 — Build & Test

Configuration and build on the intake platform, test strategy and cycles, requirements traceability, and the readiness
gate that admits stage 5. Part of the VOLT agentic program lifecycle (`/volt:run-program-lifecycle`); runs standalone or
as stage 4 of 8.

**Client request:** $ARGUMENTS

## 1. Intake

If the request above does not already answer these, ask them in one AskUserQuestion call before starting:

1. Delivery mode? Options: Brownfield (build on or extend the existing landscape); Greenfield (new build); Hybrid.
2. Platform scope? Options: Oracle ERP; Oracle EPM; Oracle HCM; SAP S/4HANA; SAP SuccessFactors; Workday; OneStream; Other.
3. What is the primary objective? Options: Detailed working document for the project team; Technical analysis and design decisions; Executive briefing for leadership.
4. Who is the target audience? Options: Project Team; Client Stakeholders; C-Suite / Board; Internal Review.

## 2. Deliverables and outcome KPIs

| Deliverable | Outcome KPI | How it is measured |
|---|---|---|
| Configured and built system increments | Config-vs-customization ratio | % of stage 3 requirements delivered by configuration per increment |
| Test strategy and cycle results | First-pass test rate | % of test cases passing on first run, by cycle |
| Requirements traceability matrix | Requirement coverage % | % of requirements traced design to build to test |
| Defect log and remediation plan | Defect leakage | Defects found after a cycle vs within it, by severity |

Use the `volt:kpi-value-realization` skill for KPI definitions. Test results are reported against the KPIs the design
promised (stage 3), not just against the test plan.

## 3. Run the phases

Run the phases **in order**. Within a phase, launch every listed agent **in parallel** (one message, several Task calls),
each with a self-contained brief: the client request, the intake answers, the delivery mode and platform, the phase name
and goal, and the outputs of earlier phases. Keep each agent's returned deliverable; later phases build on it rather than repeating it.

| Phase | Name | Agents (Task `subagent_type`) |
|---|---|---|
| 1 | Configure & Build | The configurators and specialists the intake platform names — e.g. `volt:oracle-erp-configurator`, `volt:oracle-scm-configurator`, `volt:oracle-hcm-configurator`, `volt:oracle-config-agent`, `volt:sap-fico-specialist`, `volt:sap-mm-sd-specialist`, `volt:workday-hcm-lead`, `volt:sap-sf-core-hr-lead`, `volt:onestream-specialist` |
| 2 | Test Strategy & Cycles | `volt:erp-test-lead`, `volt:erp-test-automation` |
| 3 | Traceability & Defects | `volt:requirements-traceability`, `volt:erp-test-lead` |
| 4 | Readiness Gate | `volt:erp-test-lead`, `volt:si-functional-lead`, `volt:erp-cutover-go-live-lead` |

In phase 1, launch only the configurators matching the intake platform; say so in the deliverable.

## 4. Synthesise

Write the integrated stage deliverable yourself (as the `volt:rudra` orchestrator would): executive summary, findings by phase,
the test and defect dashboard (first-pass rate, defect leakage, coverage), a recommendations table (recommendation, owning
workstream, priority, KPI it moves), the readiness-gate verdict, key risks and assumptions, next steps into stage 5
(`/volt:run-lifecycle-data-cutover`). Resolve disagreements between agents explicitly and attribute key points to the agent that raised them.

## 5. Verify before handing over

- Every figure is sourced (client input, a tool, or a cited benchmark) or labelled as an estimate.
- Every requirement in the traceability matrix traces to a stage 3 design decision.
- First-pass test rate and defect leakage are reported per cycle, not averaged away.
- Gaps in the client data are listed, not papered over.

If the user wants a client-ready file, produce it with the document skills (docx, pptx, xlsx) from the
anthropic-agent-skills plugin.
