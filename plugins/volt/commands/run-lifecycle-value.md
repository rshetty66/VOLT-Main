---
disable-model-invocation: true
description: "VOLT workflow: Program Lifecycle Stage 7 — Value Realization. Benefits register tracking, KPI trend dashboard, value case refresh, executive value review. (3 phases, 6 specialist agents)"
argument-hint: "[client situation, scope, platforms, and what the deliverable must answer]"
---

# VOLT workflow: Program Lifecycle Stage 7 — Value Realization

Benefits realization: track the benefits register against actuals, publish the KPI trend dashboard, refresh the value
case (ROI, NPV, payback) and run the executive value review. Closes the loop the charter and benefits register opened in
stage 0. Part of the VOLT agentic program lifecycle (`/volt:run-program-lifecycle`); runs standalone or as stage 7 of 8,
and re-runs each reporting period.

**Client request:** $ARGUMENTS

## 1. Intake

If the request above does not already answer these, ask them in one AskUserQuestion call before starting:

1. Reporting period? Options: Post-go-live month 1–3 (hypercare); Quarter end; Annual review.
2. What is the primary objective? Options: Executive briefing for leadership; Detailed working document for the project team; Strategic assessment and recommendations.
3. Who is the target audience? Options: C-Suite / Board; Project Team; Client Stakeholders; Internal Review.
4. Does the stage 0 benefits register and KPI baseline exist? If not, say so and rebuild the baseline from client data before reporting.

## 2. Deliverables and outcome KPIs

| Deliverable | Outcome KPI | How it is measured |
|---|---|---|
| Benefits realization report | Benefits realized vs plan | Cumulative realized benefits vs the benefits register, by lever (cost, revenue enablement, risk, optionality) |
| KPI trend dashboard | Close cycle time; cost-of-finance %; manual JE % | Each KPI vs its stage 0 baseline and the APQC top-quartile benchmark |
| Value case refresh | ROI; payback period | Actuals vs the stage 2 business case, with variance explained |
| Continuous improvement backlog | Automation rate trend | New automation and optimization candidates per quarter, each with a value estimate |

Domain accelerators report into this stage against their own scorecards — for payables, the pilot scorecard in
`docs/design/intelligent-payables-plan.md` (touchless processing, approval speed, discount capture, cash forecast
accuracy, supplier service, control integrity, economic value) feeds the benefits realization report and KPI trend
dashboard.

Use the `volt:kpi-value-realization` skill for the KPI compass, the value thesis and the financial model. A benefit that
cannot be traced to the register is reported as unquantified upside, not counted.

## 3. Run the phases

Run the phases **in order**. Within a phase, launch every listed agent **in parallel** (one message, several Task calls),
each with a self-contained brief: the client request, the intake answers, the phase name and goal, and the outputs of
earlier phases and stages. Keep each agent's returned deliverable; later phases build on it rather than repeating it.

| Phase | Name | Agents (Task `subagent_type`) |
|---|---|---|
| 1 | KPI Baseline & Measurement Design | `volt:benefits`, `volt:pmo-tracker`, `volt:financial-modeling-agent` |
| 2 | Realization Reporting | `volt:change-measurement-value-lead`, `volt:financial-modeling-agent`, `volt:apqc-researcher` |
| 3 | Executive Value Review | `volt:fact-check-agent`, `volt:creative-designer` |

## 4. Synthesise

Write the integrated stage deliverable yourself (as the `volt:rudra` orchestrator would): executive summary, the KPI scorecard
(baseline, target, actual, trend, owner per KPI), benefits realized vs plan by lever, the refreshed value case with variance
explained, a recommendations table (recommendation, owning workstream, priority, KPI it moves), key risks and assumptions,
and the continuous improvement backlog. Resolve disagreements between agents explicitly and attribute key points to the agent
that raised them.

## 5. Verify before handing over

- Every figure is sourced (client input, a tool, or a cited benchmark) or labelled as an estimate.
- Every reported benefit traces to the benefits register; every KPI trend cites its measurement source and period.
- Variance against the business case is explained, not hidden.
- Gaps in the client data are listed, not papered over.

If the user wants a client-ready file, produce it with the document skills (docx, pptx, xlsx) from the
anthropic-agent-skills plugin.
