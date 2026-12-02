---
disable-model-invocation: true
description: "VOLT workflow: Agentic Program Lifecycle (Master). Next-generation agentic delivery for brownfield and greenfield programs — mobilize, assess, select, design, build, migrate, adopt, realize value. Every stage deliverable is tied to a project outcome KPI."
argument-hint: "[client situation, scope, platforms, and what the deliverable must answer]"
---

# VOLT workflow: Agentic Program Lifecycle (Master)

One methodology spine for the whole program, brownfield or greenfield. Eight stages, each producing named
deliverables that are tied to project outcome KPIs. Runs the stages in order; each stage can also be run
standalone through its own command (`/volt:run-lifecycle-<stage>`).

**Client request:** $ARGUMENTS

## 1. Intake

If the request above does not already answer these, ask them in one AskUserQuestion call before starting:

1. Delivery mode? Options: Brownfield (replace, upgrade or migrate an existing landscape); Greenfield (new target-state build); Hybrid.
2. Starting point? Options: Run all stages from mobilization; Resume from a named stage (earlier stage outputs exist).
3. Platform scope? Options: ERP (Oracle, SAP, Workday, D365, NetSuite); EPM (Oracle EPM, OneStream, Anaplan); HCM; Multiple.
4. Who is the target audience? Options: C-Suite / Board; Project Team; Client Stakeholders; Internal Review.

The mode answer changes what each stage produces (see the stage commands) but never the KPI discipline:
every deliverable states its baseline, target, measurement source and accountable owner.

## 2. Deliverables and outcome KPIs (program level)

| Stage | Command | Flagship deliverable | Outcome KPI |
|---|---|---|---|
| 0. Mobilize & Govern | `/volt:run-lifecycle-mobilize` | Program charter + benefits register with KPI baseline | Benefits-at-plan %, decision cycle time |
| 1. Assess | `/volt:run-lifecycle-assess` | Current-state diagnostic + APQC benchmark scorecard | Cost per transaction, benchmark quartile position |
| 2. Select & Strategize | `/volt:run-lifecycle-select` | Platform selection scorecard + AI use-case portfolio | TCO delta, fit-gap coverage % |
| 3. Design | `/volt:run-lifecycle-design` | To-be process flows, CoA/data model, integration & security architecture | Manual JE %, touch-time reduction, automation rate |
| 4. Build & Test | `/volt:run-lifecycle-build` | Configured system, test results, requirements traceability matrix | First-pass test rate, defect leakage |
| 5. Data & Cutover | `/volt:run-lifecycle-data-cutover` | Migration runbook, S2T mappings, cutover plan, recon certificates | Data quality %, cutover duration, recon tie-out rate |
| 6. Deploy & Adopt | `/volt:run-lifecycle-adopt` | Training assets, adoption dashboard, hypercare plan | Adoption rate, ticket decay rate, time-to-proficiency |
| 7. Value Realization | `/volt:run-lifecycle-value` | Benefits realization report + KPI trend dashboard | Close cycle time, ROI/payback, cost-of-finance % |

## 3. Run the stages

Run the stages **in order** (or from the resume point). Within a stage, launch every listed agent **in parallel**
(one message, several Task calls), each with a self-contained brief: the client request, the intake answers, the
delivery mode, the stage name and goal, and the outputs of earlier stages. Keep each agent's returned deliverable;
later stages build on it rather than repeating it. For the full phase tables and KPI obligations of a stage, follow
its command file.

| Stage | Name | Core agents (Task `subagent_type`) |
|---|---|---|
| 0 | Mobilize & Govern | `volt:pmo-tracker`, `volt:policy-harmonization`, `volt:workshop-facilitator`, `volt:fact-check-agent` |
| 1 | Assess | `volt:apqc-researcher`, `volt:si-finance-process-lead`, `volt:internal-audit-agent`, `volt:transformation-diagnostician`, `volt:financial-modeling-agent` |
| 2 | Select & Strategize | `volt:solution-architect`, `volt:si-data-analytics-lead`, `volt:financial-modeling-agent`, `volt:fact-check-agent` |
| 3 | Design | `volt:coa-designer`, `volt:si-functional-lead`, `volt:si-integration-lead`, `volt:si-security-controls-lead`, `volt:erp-solution-architect` |
| 4 | Build & Test | platform configurators per intake, `volt:erp-test-lead`, `volt:erp-test-automation`, `volt:requirements-traceability` |
| 5 | Data & Cutover | `volt:erp-data-migration-lead`, `volt:erp-data-loader`, `volt:erp-cutover-go-live-lead`, `volt:consolidation-reporting-agent` |
| 6 | Deploy & Adopt | `volt:si-change-management-lead`, `volt:persona-based-change-lead`, `volt:business-readiness-lead`, `volt:change-measurement-value-lead` |
| 7 | Value Realization | `volt:benefits`, `volt:financial-modeling-agent`, `volt:change-measurement-value-lead`, `volt:apqc-researcher` |

Mode differences the agents must respect:

- **Brownfield**: stage 1 inventories the legacy landscape; stage 3 designs migration-aware deltas; stage 5 runs
  extraction, parallel runs and cutover; hypercare tracks decay against the old-world baseline.
- **Greenfield**: stage 1 scopes the target-state boundary instead of a legacy inventory; stage 3 designs clean-core
  target state; stage 5 is an initial load and opening balances, not a conversion; stage 6 emphasizes time-to-proficiency
  on unfamiliar processes.

## 4. Synthesise

Write the integrated program deliverable yourself (as the `volt:rudra` orchestrator would): executive summary, the
stage-by-stage deliverable map, one consolidated outcome-KPI scorecard (baseline, target, current, trend, owner per KPI),
a recommendations table (recommendation, owning workstream, priority, KPI it moves), key risks and assumptions, next steps.
Resolve disagreements between agents explicitly and attribute key points to the agent that raised them.

## 5. Verify before handing over

- Every figure is sourced (client input, a tool, or a cited benchmark) or labelled as an estimate.
- Each recommendation traces to a stage finding.
- Every deliverable has a baseline, a target, a measurement source and an owner for its KPI; use the
  `volt:kpi-value-realization` skill for KPI definitions, benchmarks and the value thesis.
- Gaps in the client data are listed, not papered over.

If the user wants a client-ready file, produce it with the document skills (docx, pptx, xlsx) from the
anthropic-agent-skills plugin.
