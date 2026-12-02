---
disable-model-invocation: true
description: "VOLT workflow: Program Lifecycle Stage 1 — Assess. Current-state diagnostic, APQC benchmarks, brownfield landscape inventory, gap analysis and value pool. (4 phases, 9 specialist agents)"
argument-hint: "[client situation, scope, platforms, and what the deliverable must answer]"
---

# VOLT workflow: Program Lifecycle Stage 1 — Assess

Full current-state assessment with APQC benchmarks, gap analysis and a quantified value pool. In brownfield mode it
also inventories the legacy landscape; in greenfield mode it scopes the target-state boundary. Part of the VOLT agentic
program lifecycle (`/volt:run-program-lifecycle`); runs standalone or as stage 1 of 8.

**Client request:** $ARGUMENTS

## 1. Intake

If the request above does not already answer these, ask them in one AskUserQuestion call before starting:

1. Delivery mode? Options: Brownfield (existing landscape — legacy inventory included); Greenfield (new build — target-state boundary instead); Hybrid.
2. What is the primary objective? Options: Strategic assessment and recommendations; Detailed working document for the project team; Executive briefing for leadership; Technical analysis and design decisions.
3. Who is the target audience? Options: C-Suite / Board; Project Team; Client Stakeholders; Internal Review.
4. Has stage 0 run (charter and benefits register exist)? If yes, anchor the KPI baseline to it.

## 2. Deliverables and outcome KPIs

| Deliverable | Outcome KPI | How it is measured |
|---|---|---|
| Current-state finance and process diagnostic | Cost per transaction | Cost of each in-scope process per transaction vs APQC top quartile |
| APQC benchmark scorecard | Benchmark quartile position | APQC metrics per process area, current vs top-quartile gap |
| Landscape and technical inventory (brownfield) | Legacy footprint reduction % | Count and run cost of legacy applications and customizations vs target state |
| Gap analysis and value pool | Benefits at stake | Quantified annual value per gap, feeding the benefits register |

Use the `volt:kpi-value-realization` skill for KPI definitions and benchmarks. Every assessment finding must state which
outcome KPI it moves and by how much, or it is flagged as unquantified.

## 3. Run the phases

Run the phases **in order**. Within a phase, launch every listed agent **in parallel** (one message, several Task calls),
each with a self-contained brief: the client request, the intake answers, the delivery mode, the phase name and goal, and the outputs of
earlier phases. Keep each agent's returned deliverable; later phases build on it rather than repeating it.

| Phase | Name | Agents (Task `subagent_type`) |
|---|---|---|
| 1 | Current State Diagnostic | `volt:apqc-researcher`, `volt:si-finance-process-lead`, `volt:internal-audit-agent`, `volt:transformation-diagnostician` |
| 2 | Landscape & Technical Inventory | `volt:si-data-architect`, `volt:solution-architect` |
| 3 | Gap Analysis & Benchmarks | `volt:apqc-researcher`, `volt:accounting-policy-engine`, `volt:esg-reporting-agent` |
| 4 | Recommendations & Value Pool | `volt:financial-modeling-agent`, `volt:si-finance-process-lead` |

## 4. Synthesise

Write the integrated stage deliverable yourself (as the `volt:rudra` orchestrator would): executive summary, findings by phase,
a recommendations table (recommendation, owning workstream, priority, KPI it moves, value at stake), the benchmark scorecard,
the quantified value pool feeding the benefits register, key risks and assumptions, next steps into stage 2 (`/volt:run-lifecycle-select`).
Resolve disagreements between agents explicitly and attribute key points to the agent that raised them.

## 5. Verify before handing over

- Every figure is sourced (client input, a tool, or a cited benchmark) or labelled as an estimate.
- Each recommendation traces to a phase finding and names its outcome KPI.
- Benchmark claims cite the APQC source; value-pool numbers state their assumptions.
- Gaps in the client data are listed, not papered over.

If the user wants a client-ready file, produce it with the document skills (docx, pptx, xlsx) from the
anthropic-agent-skills plugin.
