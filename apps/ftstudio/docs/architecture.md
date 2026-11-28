# Architecture

## System context

```
Your existing GUI / chat assistant
            │  REST (JSON, CORS-configurable)
            ▼
┌────────────────────────────────────────────────────────────┐
│ FastAPI server (src/ftstudio/api/server.py)                │
│   routes: chat · metrics · query · prototypes · catalog    │
├────────────────────────────────────────────────────────────┤
│ Orchestrator (agents/orchestrator.py)                      │
│   plan → dispatch specialists → synthesize → provenance    │
│   (Opus when configured; honest single-provider labeling   │
│    otherwise)                                              │
├────────────────────────────────────────────────────────────┤
│ Agent gateway (agents/gateway.py)                          │
│   12 governed specialists; schema-validated responses;     │
│   retrieval tools only - no facts from model weights       │
├──────────────────────────────┬─────────────────────────────┤
│ Model router (providers/)    │ Retrieval facade            │
│   mistral │ openai-compatible│   (analytics/retrieval_     │
│   anthropic (orchestrator)   │    facade.py)               │
│   demo (deterministic)       │        │                    │
├──────────────────────────────┼────────┼────────────────────┤
│ SQL guard + query service    │ Domain layer                │
│ (allowlist, params, limits)  │ (metrics, rules engine)     │
├──────────────────────────────┴─────────────────────────────┤
│ Data packs (seed/generator.py) → SQLite local / Databricks │
└────────────────────────────────────────────────────────────┘
```

## Boundaries and contracts

| Boundary | Contract | Rule |
| --- | --- | --- |
| GUI → API | REST JSON, OpenAPI schema | No session state; CORS-configurable |
| Chat → agents | `AgentResponse` (pydantic, schema-validated) | Malformed model output → deterministic fallback |
| Orchestrator → providers | `ModelRequest`/`ModelResponse` | Shared error taxonomy; timeouts/rate limits mapped |
| Anything → data | Named query templates | SQL guard: read-only, allowlist, params, row limits |
| Rules engine | Versioned effective-dated rules | Deterministic; previews only; never posts |
| Charts | `validate_chart_spec` allowlist | Specs trace to query results; no model-generated code |

## Key decisions

1. **SQLite local store** shared schema with the Databricks notebook so the
   demo and the optional Databricks path stay consistent.
2. **Deterministic demo provider** instead of stubs: the whole vertical
   slice runs with zero credentials, and tests never hit the network.
3. **Opus as coordinator, specialists as tools** via an explicit gateway -
   no direct model-to-model access, no shared weights, every handoff audited
   with correlation IDs.
4. **Data-classification ceilings** enforced in the router; restricted data
   never silently reaches an external hosted route.
5. **Knowledge library stores metadata and references**, not copyrighted
   standard text.

## Orchestration in Claude Code (development use)

The same gateway pattern can be exposed to a Claude Code session via an MCP
server wrapping `AgentGateway.invoke` (planned: `mcp/` package). The
application runtime never depends on Claude Code or any Anthropic
subscription.

## Sequence: chat turn

```
GUI → POST /api/chat
  → Orchestrator.plan (Opus JSON plan, or deterministic intent routing)
  → Gateway.invoke(agent_id) ×N  [parallel; each agent: its own prompt,
      retrieval tools, classification ceiling]
  → schema validation → synthesis (provider) or deterministic composition
  → ChatAnswer {summary, detail, key_numbers, evidence, agents_consulted,
      provenance labels, route, missing_evidence}
  → audit record (correlation ID, route, agents, duration)
→ GUI
```
