---
disable-model-invocation: true
description: "VOLT workflow: Program Lifecycle Stage 0 — Mobilize & Govern. Charter, governance, policy baseline, workshop plan, benefits register with KPI baseline. (4 phases, 10 specialist agents)"
argument-hint: "[client situation, scope, platforms, and what the deliverable must answer]"
---

# VOLT workflow: Program Lifecycle Stage 0 — Mobilize & Govern

Program mobilization: charter, governance, policy review, workshop planning, and the benefits register that carries
the KPI baseline for the whole lifecycle. Part of the VOLT agentic program lifecycle (`/volt:run-program-lifecycle`);
runs standalone or as stage 0 of 8.

**Client request:** $ARGUMENTS

## 1. Intake

If the request above does not already answer these, ask them in one AskUserQuestion call before starting:

1. Delivery mode? Options: Brownfield (existing landscape); Greenfield (new build); Hybrid.
2. What is the primary objective? Options: Strategic assessment and recommendations; Detailed working document for the project team; Executive briefing for leadership; Technical analysis and design decisions.
3. Who is the target audience? Options: C-Suite / Board; Project Team; Client Stakeholders; Internal Review.

## 2. Deliverables and outcome KPIs

| Deliverable | Outcome KPI | How it is measured |
|---|---|---|
| Program charter and governance model (RACI, decision rights, stage gates) | Decision cycle time; benefits-at-plan % | Days from issue raised to decision at each gate; % of planned benefits with an accountable owner at charter sign-off |
| Requirements and policy baseline | Policy coverage % | % of finance policies reviewed and harmonized before design starts |
| Workshop plan and mobilization calendar | Mobilization lead time | Days from charter sign-off to first design workshop |
| Benefits register with KPI baseline | Benefits-at-plan % | % of program value tracked from day 1 with baseline, target and owner |

Use the `volt:kpi-value-realization` skill for KPI definitions, benchmarks and the value thesis. The benefits register
produced here is the KPI backbone: every later stage deliverable reports against it.

## 3. Run the phases

Run the phases **in order**. Within a phase, launch every listed agent **in parallel** (one message, several Task calls),
each with a self-contained brief: the client request, the intake answers, the delivery mode, the phase name and goal, and the outputs of
earlier phases. Keep each agent's returned deliverable; later phases build on it rather than repeating it.

| Phase | Name | Agents (Task `subagent_type`) |
|---|---|---|
| 1 | Program Planning & Mobilization | `volt:pmo-tracker`, `volt:project-knowledge-base`, `volt:data-safeguard` |
| 2 | Requirements & Policy Gathering | `volt:policy-harmonization`, `volt:project-knowledge-base`, `volt:si-finance-process-lead`, `volt:apqc-researcher` |
| 3 | Design Workshop Planning | `volt:workshop-facilitator`, `volt:si-functional-lead`, `volt:creative-designer` |
| 4 | Quality Assurance & Delivery | `volt:fact-check-agent`, `volt:data-safeguard`, `volt:pmo-tracker` |

## 4. Synthesise

Write the integrated stage deliverable yourself (as the `volt:rudra` orchestrator would): executive summary, findings by phase,
a recommendations table (recommendation, owning workstream, priority, KPI it moves), the signed-off benefits register with the
KPI baseline, key risks and assumptions, next steps into stage 1 (`/volt:run-lifecycle-assess`).
Resolve disagreements between agents explicitly and attribute key points to the agent that raised them.

## 5. Verify before handing over

- Every figure is sourced (client input, a tool, or a cited benchmark) or labelled as an estimate.
- Each recommendation traces to a phase finding.
- Every KPI in the benefits register has a baseline, a target, a measurement source and an owner.
- Gaps in the client data are listed, not papered over.

If the user wants a client-ready file, produce it with the document skills (docx, pptx, xlsx) from the
anthropic-agent-skills plugin.
