---
disable-model-invocation: true
description: "VOLT workflow: Program Lifecycle Stage 6 — Deploy & Adopt. Change impact and personas, SOPs, training and digital adoption, business readiness, adoption measurement. (5 phases, 14 specialist agents)"
argument-hint: "[client situation, scope, platforms, and what the deliverable must answer]"
---

# VOLT workflow: Program Lifecycle Stage 6 — Deploy & Adopt

Organizational readiness and adoption: change impact and persona mapping, SOPs and process documentation, training and
digital adoption, business readiness, and adoption measurement. Part of the VOLT agentic program lifecycle
(`/volt:run-program-lifecycle`); runs standalone or as stage 6 of 8.

**Client request:** $ARGUMENTS

## 1. Intake

If the request above does not already answer these, ask them in one AskUserQuestion call before starting:

1. Delivery mode? Options: Brownfield (users move from a known system — emphasize delta training); Greenfield (unfamiliar processes — emphasize time-to-proficiency); Hybrid.
2. What is the primary objective? Options: Strategic assessment and recommendations; Detailed working document for the project team; Executive briefing for leadership; Technical analysis and design decisions.
3. Who is the target audience? Options: C-Suite / Board; Project Team; Client Stakeholders; Internal Review.
4. Has stage 5 run (cutover date known)? Anchor the readiness timeline to it.

## 2. Deliverables and outcome KPIs

| Deliverable | Outcome KPI | How it is measured |
|---|---|---|
| Change impact and persona map | Resistance risk index | Impacted roles per persona, each with a mitigation and an owner |
| SOPs and process documentation | SOP coverage % | % of go-live processes with an approved SOP |
| Training assets and learning paths | Time-to-proficiency | Days to competency per role, by persona |
| Digital adoption and readiness dashboard | Adoption rate | % of target users active on the new platform per week |
| Hypercare and adoption measurement plan | Ticket decay rate | Support tickets per week through hypercare, vs the decay target |

Use the `volt:kpi-value-realization` skill for KPI definitions. Adoption metrics feed stage 7's value report; set their
measurement cadence here, not after go-live.

## 3. Run the phases

Run the phases **in order**. Within a phase, launch every listed agent **in parallel** (one message, several Task calls),
each with a self-contained brief: the client request, the intake answers, the delivery mode, the phase name and goal, and
the outputs of earlier phases. Keep each agent's returned deliverable; later phases build on it rather than repeating it.

| Phase | Name | Agents (Task `subagent_type`) |
|---|---|---|
| 1 | Change Impact & Persona Discovery | `volt:change-impact-assessment-lead`, `volt:persona-based-change-lead`, `volt:agentic-change-orchestrator` |
| 2 | SOPs & Process Documentation | `volt:sop-generator`, `volt:process-flow`, `volt:si-change-management-lead` |
| 3 | Training & Digital Adoption | `volt:training-content-builder`, `volt:learning-path-designer`, `volt:ai-learning-experience-architect`, `volt:digital-adoption-platform-architect`, `volt:creative-designer` |
| 4 | Business Readiness & Resistance Analytics | `volt:business-readiness-lead`, `volt:ai-resistance-analytics-lead`, `volt:ocm-accelerator` |
| 5 | Adoption Measurement | `volt:change-measurement-value-lead` |

## 4. Synthesise

Write the integrated stage deliverable yourself (as the `volt:rudra` orchestrator would): executive summary, findings by phase,
the readiness dashboard (SOP coverage, training completion, adoption rate, ticket decay), a recommendations table
(recommendation, owning workstream, priority, KPI it moves), key risks and assumptions, next steps into stage 7
(`/volt:run-lifecycle-value`). Resolve disagreements between agents explicitly and attribute key points to the agent that raised them.

## 5. Verify before handing over

- Every figure is sourced (client input, a tool, or a cited benchmark) or labelled as an estimate.
- Each persona has at least one mitigation and one measurement.
- Adoption and ticket metrics have a baseline, a target and a cadence agreed before go-live.
- Gaps in the client data are listed, not papered over.

If the user wants a client-ready file, produce it with the document skills (docx, pptx, xlsx) from the
anthropic-agent-skills plugin.
