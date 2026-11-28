# Model providers

The app has its own runtime model configuration. End users never need Claude
Code or an Anthropic subscription to run it. All keys stay server-side via
environment variables; nothing is ever logged or committed.

## Providers (implemented adapters)

| Provider | Route | Config | Role |
| --- | --- | --- | --- |
| `demo` | local, deterministic | none - always available | No-key mode; composes grounded answers from retrieval only |
| `mistral` | Mistral-hosted API | `MISTRAL_API_KEY`, `MISTRAL_CHAT_MODEL` | Chat/synthesis/agent tasks |
| `openai-compatible` | self-hosted (e.g. vLLM serving Mistral open-weight models) or any compatible endpoint | `OPENAI_COMPATIBLE_BASE_URL`, `OPENAI_COMPATIBLE_API_KEY`, `OPENAI_COMPATIBLE_MODEL` | Chat/synthesis |
| `anthropic` | hosted API | `ANTHROPIC_API_KEY`, `ANTHROPIC_ORCHESTRATOR_MODEL` | **Orchestration coordinator only** (e.g. Opus) |

Notes verified 2026-11-28; re-verify before each release:

- Mistral model IDs, availability, license, and terms are model- and
  version-specific: https://docs.mistral.ai/models - do not hardcode a model
  ID as a universal default; `MISTRAL_CHAT_MODEL` is configuration.
- "Open-weight" is not "open-source": check each model card/license before
  advertising support or redistributing weights.
- Mistral's legacy fine-tuning API/features are documented as deprecated with
  no replacement; verify current support before proposing fine-tuning. This
  app prefers retrieval + deterministic rules for authoritative content.

## Router policy (providers/router.py)

- Explicit user/provider selection wins: `Router.select("mistral", ...)`.
- Auto mode: orchestration prefers Opus when configured; otherwise the best
  configured chat provider; otherwise demo.
- **Data-classification ceiling** per provider. `demo` accepts anything;
  hosted routes are limited to `internal` by descriptor and to
  `FTSTUDIO_MAX_DATA_CLASSIFICATION` globally. A request above the ceiling
  raises `PermissionError` - there is **no silent external fallback** for
  restricted data.
- Every call is audit-recorded (provider, model, task, classification,
  `external_transmission` true/false).
- Errors map to a shared taxonomy: timeout, rate limit, auth,
  unavailable, malformed output - each produces an actionable message or a
  graceful degraded result.

## Orchestrator modes

| Mode | When | Label shown to users |
| --- | --- | --- |
| `opus` | `ANTHROPIC_API_KEY` set and orchestrator mode `auto`/`opus` | "Opus-led orchestration" - Opus plans, invokes specialist agents through the gateway, synthesizes with provenance |
| `single-provider` | No Anthropic key | "single-provider / alternate-orchestrator" - explicitly **not** an Opus-to-Mistral handoff |
| deterministic-intent | No providers at all | Answers composed deterministically from retrieval |

The orchestrator never implies model-to-model access: specialists are
invoked through `AgentGateway` with typed, schema-validated responses,
correlation IDs, tool traces, and audit records.

## Specialist agent profiles

12 governed agents (`agents/registry.py`), each with its own system prompt,
retrieval-tool allowlist, classification ceiling, and prompt version:
`policy-retrieval`, `accounting-event-rules`, `sox-controls`,
`osfi-regulatory`, `tax`, `esg-climate`, `risk-ecl`, `basel-capital`,
`fpna-profitability`, `finance-data-catalog`, `analytics-query`,
`enterprise-application-map`. Scopes are intentionally narrow; a prohibited
cross-scope tool access is denied by construction (test-enforced).

## Model customization policy

1. Versioned retrieval libraries for authoritative, frequently changing
   facts (implemented).
2. Prompting + constrained tools for role/schema/workflow (implemented).
3. Fine-tuning only with documented evaluation need, runtime support,
   license permission, and approved model-risk review (not implemented;
   verify current vendor support first).

Never embed policy text, tax rates, regulatory thresholds, or accounting
treatments in weights as the sole source of truth.
