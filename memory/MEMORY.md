# Memory index

Short index only. Read this, `open-loops.md` and `decisions.md` at the start of every session.

- Goal: see the "Project goal" section of `CLAUDE.md`.
- Owner: Rakesh (GitHub `rshetty66`). Wants to see proposals before anything changes; nothing merges without his OK.
- Standing rule: remove clutter, keep code and VOLT skills lean. No garbage features.
- `open-loops.md`: unfinished items, with dates.
- `decisions.md`: decisions made, with dates and one-line reasons.
- `log/`: one short log per session, named `<YYYY-MM-DD>.md`.
- Plan: `volt-ledger/plan/cfo-finance-brain-plan.md` (project files). Phases 0 and 1 merged (PRs 89, 90).
- FSDF schema and synthetic data: `apps/volt-ledger/fsdf`.
- Goal planner: `plan_finance_goal` in `apps/volt-console/server/goals.ts` (draft PR 91).
- PRs 80 to 90 are merged.
- Bank reconciliation, variance analysis and attestation inventory (seed for recon and variance agents): `docs/volt/research/bank-recon-variance-inventory/` (`build_inventory.py` is the source of truth; writes `inventory.xlsx` and `inventory.json`).
