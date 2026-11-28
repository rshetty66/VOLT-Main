# Roadmap

Status labels: **implemented+tested** · **demo/mock** · **planned**

## Implemented and tested (v0.1.0)

- Deterministic synthetic banking data pack (20 tables, ~4.3k rows, seeded)
- Metric catalog with definitions/grain/logic; 8 metric endpoints
- SQL guard + allowlisted parameterized read-only query service
- Accounting rules engine: effective-dated rules, journal previews,
  regression suite, exception path for pre-effective-date events
- Provider adapters: demo (deterministic), Mistral, OpenAI-compatible,
  Anthropic (orchestrator role); router with classification policy
- 12 governed specialist agents via schema-validating gateway
- Orchestrator: Opus-led planning when configured; honest single-provider /
  deterministic labeling otherwise
- Chart-spec allowlist + builder; prototype definitions (5); connector
  catalog (10 systems, demo-mock)
- Audit trail; demo seed CLI; Databricks notebook; CI (tests + gitleaks +
  pip-audit); 68 pytest tests

## Next milestones

1. **MCP server package** (`mcp/`): expose `AgentGateway.invoke` to Claude
   Code sessions for development-time Opus<->Mistral orchestration.
2. **Real evaluations**: compact finance-question eval set with expected
   tables/evidence/hallucination checks; track groundedness, tool success,
   latency, and token cost by provider.
3. **Additional data packs**: US CECL (distinct from IFRS 9), insurance,
   wealth/AM, payments; treasury/ALM; tax provision detail.
4. **Real Databricks connector** (documented interface → implemented):
   tested against a Free Edition workspace; capability detection.
5. **Auth + multi-workspace isolation** before any shared deployment.
6. **Enterprise connectors**: real read-only adapters via documented APIs
   with user-supplied sandbox credentials; write operations stay disabled
   until approval gates, idempotency, audit, and rollback exist.
7. **Streaming chat** (SSE) for long-running orchestrations.

## Explicitly out of scope for v0.1.0

- Posting journals to any real system; regulatory filing generation.
- Multi-tenancy, SSO, row-level security.
- Fine-tuning infrastructure (deprecated at Mistral; needs evaluation +
  model-risk approval).
- Frontend/GUI (integration is the host application's responsibility).
