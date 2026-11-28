# Finance Transformation Intelligence Studio

A governed **backend API** for finance transformation analytics, evidence-led
AI assistance, and accounting-rules prototyping — built on synthetic
financial-services data packs. Designed to be integrated with **your existing
GUI and chat assistant**: this repository ships the API, domain logic, data
packs, model-provider adapters, and specialist agent gateway. No frontend is
included.

> **Synthetic demonstration data.** Not a system of record, an accounting
> engine, a regulatory filing engine, or a substitute for qualified finance,
> risk, compliance, or audit review.

## What it does

- **Finance analytics API** — deterministic metrics for close readiness,
  reconciliation breaks, journal quality, actual vs budget variance, product
  profitability, cash position, ECL allowance, and NII, each with definition,
  grain, currency, source table, and calculation logic.
- **Evidence-led chat backend** — POST a question; an orchestrator routes it
  to governed specialist agents (policy, accounting-event rules, SOX controls,
  OSFI, tax, ESG, risk/ECL, Basel capital, FP&A, data catalog, analytics
  query, enterprise-application map). Every answer carries provenance: agent
  results, retrieved facts, sources, assumptions, and missing evidence.
- **Accounting rules engine (prototype)** — business events → reviewable
  journal previews via versioned, effective-dated rules. Deterministic; never
  posts; LLMs never invent accounting treatment.
- **Multi-model provider layer** — Mistral-hosted API, any OpenAI-compatible
  endpoint (e.g. self-hosted Mistral open-weight models on vLLM), Anthropic
  (as orchestration coordinator only), and an always-available deterministic
  demo provider. Explicit selection, data-classification policy, no silent
  external fallback.
- **Read-only query service** — named, allowlisted, parameterized templates
  with row limits and a SQL guard. Chart specs are validated against an
  allowlist before your GUI renders them.
- **Optional Databricks Free Edition integration** — setup notebook and
  schema shared with the local demo. Learning/experimentation only.

## Quick start (no API key required)

```bash
pip install -r requirements.txt
python scripts/seed_demo.py          # deterministic synthetic seed
python -m ftstudio.api.run           # serves http://127.0.0.1:8642
```

- Interactive OpenAPI docs: `http://127.0.0.1:8642/docs`
- Without any provider keys the app runs in **deterministic demo mode**:
  answers are composed from the synthetic data with full evidence, and the
  status endpoint honestly reports `single-provider` routing.

### Try it

```bash
curl -s localhost:8642/api/status | jq .models.orchestrator
curl -s -X POST localhost:8642/api/chat \
  -H 'Content-Type: application/json' \
  -d '{"question":"How many reconciliation breaks are open and what are the root causes?"}' | jq .answer_summary
curl -s localhost:8642/api/metrics/ecl_allowance | jq .metric_definition
curl -s -X POST localhost:8642/api/query \
  -H 'Content-Type: application/json' \
  -d '{"template":"journals_by_period","params":["2025-06"],"row_limit":10}' | jq .rows
```

## API surface (for your GUI / chat assistant)

| Endpoint | Purpose |
| --- | --- |
| `GET /api/health`, `GET /api/status` | Health; provider/agent/Databricks status (configuration only, never secrets) |
| `POST /api/chat` | Evidence-led Q&A: `{question}` → answer + agent results + evidence + provenance + route label |
| `GET /api/metrics/{metric}` | Deterministic metric result as a validated chart spec |
| `GET /api/query/templates`, `POST /api/query` | Allowlisted, parameterized, read-only queries (drill-through) |
| `GET /api/prototypes[/{id}]` | Validated prototype workflow definitions (prototype-only labeled) |
| `GET /api/catalog/connectors` | Enterprise application landscape (demo-mock adapters) |
| `GET /api/catalog/knowledge`, `/api/catalog/controls` | Governed knowledge/control library metadata |
| `POST /api/admin/seed` | Re-seed/reset the demo database |
| `GET /api/audit/recent` | Recent audit events (provider calls, agent invocations, queries) |

CORS is configurable via `FTSTUDIO_CORS_ORIGINS` so your GUI can call the API
directly from a browser.

## Configuration

Copy `.env.example` to `.env`. Everything is optional except the demo pack.
Keys stay server-side; never commit `.env`. See
[docs/model-providers.md](docs/model-providers.md) for provider setup and
[docs/databricks-free-edition.md](docs/databricks-free-edition.md) for the
optional Databricks path.

## Repository layout

```
src/ftstudio/
  api/         FastAPI routes and app factory
  analytics/   SQL guard, read-only query service, retrieval facade
  domain/      deterministic metrics + accounting rules engine
  seed/        synthetic data generator + SQLite store
  providers/   model interface, Mistral/OpenAI-compatible/Anthropic/demo adapters, router
  agents/      specialist registry, gateway, orchestrator
  charts/      allowlisted chart specs and builder
  prototypes/  prototype schema, library, connector catalog
  audit/       append-only audit trail
tests/         pytest suite (68 tests)
docs/          architecture, data packs, providers, Databricks, security, roadmap
notebooks/     Databricks Free Edition setup
scripts/       one-command demo seed
```

## Feature status

- **Implemented and tested**: synthetic banking data pack (deterministic),
  metric catalog, SQL guard + read-only query service, accounting rules
  engine with effective-dated rules and regression checks, provider adapters
  (demo, Mistral, OpenAI-compatible, Anthropic), router with
  data-classification policy, 12 governed specialist agents via the gateway,
  orchestrator (Opus when configured / honest single-provider labeling),
  chart-spec allowlist, prototype definitions, connector catalog, audit
  trail, demo seed CLI, CI.
- **Demo/mock**: enterprise connector adapters (catalog + mock status only).
- **Depends on workspace/account configuration**: Databricks endpoints,
  hosted model quotas and availability.
- **Planned (see roadmap)**: real enterprise connectors, write-capable
  operations (disabled by default), multi-tenant isolation, evaluations at
  scale.

## Limitations

- Single-user/local-demo boundary; no authentication layer yet — do not
  expose the demo server publicly.
- Knowledge library stores references and metadata only; no copyrighted
  standard text is redistributed.
- Regulatory/tax content is reference metadata verified 2026-11-28;
  re-verify each release.
- The demo mode contains no generative model: it composes answers from
  deterministic retrieval.

## Contributing

Run `PYTHONPATH=src python -m pytest tests -q` before submitting. Keep
provider/agent scopes minimal, keep secrets out of everything, and label any
illustrative rule as such. See docs/security-threat-model.md.

## License

MIT — see [LICENSE](LICENSE).
