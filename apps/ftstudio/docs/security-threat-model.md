# Security, privacy, and threat model

## Posture

- Least privilege; read-only by default everywhere.
- Secrets only via environment variables; `.env.example` documents shape;
  `.gitignore` blocks `.env*` (except example); gitleaks runs in CI.
- The demo server has **no authentication** - bind to localhost and do not
  expose it publicly. Multi-tenant isolation is explicitly out of scope for
  this release (single-user/local-demo boundary).

## Threat model

| Threat | Mitigation (implemented) |
| --- | --- |
| SQL injection via chat | LLM never emits SQL: named allowlisted templates + bound parameters; `check_sql` defense in depth (read-only, allowlist, no comments/multi-statement); SQLite opened with `PRAGMA query_only = ON` |
| Prompt injection from retrieved content | Retrieved data is framed as untrusted; agent prompts instruct to ignore embedded instructions; model output must pass schema validation before use |
| Malformed model output driving actions | `AgentResponse` pydantic validation; invalid output → deterministic fallback with flagged missing evidence |
| Secret exposure | Keys never logged (`audit._excerpt` truncates, never records keys); status endpoints expose configuration booleans only; providers read env at construction |
| Cross-user data leakage | Single-session demo: chat state scoped per request; no shared conversation store |
| Unauthorized writes | No write endpoints; rules engine only simulates journal previews; connector writes disabled by default; no credentials exist to discover |
| Unbounded resource use | Row limits (500 default / 2000 max), SQL length cap, prompt length caps, provider timeouts |
| Incorrect finance/regulatory interpretation | Deterministic metrics in code; rules are versioned and effective-dated; LLMs cannot promote rules; every answer labels provenance (facts / calculations / rules / interpretation / assumptions); refusals for missing evidence |
| Malicious data files | Only the seeded generator writes the DB; external files are not loaded |

## Data classification

`demo < internal < confidential < restricted`. The router refuses to send
data above a provider's ceiling to an external route and records
`external_transmission` in the audit trail. Hosted providers are capped at
`internal` by descriptor.

## Audit

`audit/log.py` records model calls, agent invocations, orchestrator plans,
syntheses, admin seeds, and chat requests with correlation IDs, truncated
prompt excerpts (SHA-256 for long prompts), and outcomes. Retention is
in-memory (capped at 5,000 events) with JSONL export.
