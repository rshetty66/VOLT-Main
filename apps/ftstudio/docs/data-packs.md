# Data packs

All data is **synthetic demonstration data** - generated, seeded, and
referentially consistent. No real customer, account, employee, or bank
transaction data exists anywhere in this repository.

## Banking pack v1 (implemented)

Generator: `src/ftstudio/seed/generator.py` · deterministic for a fixed seed
(default 42). Default scale: 2 legal entities, 4 business units, 6 products,
24 monthly periods (2024-01..2025-12), 120 mortgage contracts, ~420 business
events, ~4,300 rows total. Configurable: seed, entity count, contract count,
periods, anomaly rate.

| Table | Grain | Notes |
| --- | --- | --- |
| `dim_legal_entity` | entity | CA entities, CAD functional |
| `dim_business_unit` | BU | linked to entity |
| `dim_product` | product | lending/deposits/payments |
| `dim_cost_centre` | cost centre | |
| `dim_period` | month | with fiscal year |
| `dim_account` | account | 15-account illustrative CoA with FS lines |
| `dim_fx_rate` | period × currency | USD→CAD average rates |
| `fact_gl_balance` | period × entity × account | trended balances |
| `fact_journal_header` | journal | source, category, status, late/missing-mapping flags |
| `fact_journal_line` | line | DR/CR pairs |
| `fact_mortgage_contract` | contract | lifecycle status |
| `fact_business_event` | event | origination/accrual/payment/delinquency/modification/payoff/write-off |
| `fact_accounting_event` | event → rule | stable IDs, rule version, effect period |
| `fact_recon_item` | recon item | type, status, aging, root cause, preparer/reviewer |
| `fact_budget` | period × BU × product × scenario | actual/budget/forecast |
| `fact_cash` | period × entity | actual vs forecast vs facility |
| `fact_ecl_exposure` | exposure × period | stage, PD, LGD, EAD, ECL, overlay, model version (IFRS 9-style, illustrative) |
| `close_task` | task | due/actual day, on-time/late |
| `knowledge_item` | item | governed knowledge metadata (see below) |
| `control_item` | control | SOX-style control library entries |

## Relationships

`fact_business_event.contract_id → fact_mortgage_contract.contract_id`
`fact_accounting_event.event_id → fact_business_event.event_id`
`fact_accounting_event.rule_id → versioned rule registry (generator ACCOUNTING_EVENT_RULES)`
`fact_journal_line.journal_id → fact_journal_header.journal_id`
All fact dimension FKs validated by `tests/test_generator.py::test_referential_integrity`.

## Workflows supported

- Close readiness (late tasks, delays) → `close_readiness`
- Recon coverage/aging/root cause → `reconciliation_summary`
- Journal quality (late, missing mappings) → `late_journals`
- Actual vs budget variance → `variance_bridge`
- Product profitability/margin → `product_profitability`
- Cash vs forecast → `cash_position`
- ECL allowance by stage → `ecl_summary`
- NII → `nii`
- Event→rule→journal-preview traceability → `rules_engine`

## Knowledge library

`knowledge_item` carries: stable ID, type, title, issuing org, source URL,
jurisdiction, applicability, owner, approval status, effective dates,
version, retrieval date, confidentiality label, implementation status.
It stores **references and metadata only** - never copyrighted standard text.
Sources verified 2026-11-28 (OSFI CAR / E-23 / B-15 / returns, CRA corporate
rates and GST/HST-QST for financial institutions, IFRS 9, IFRS S1/S2, Basel
Framework). Re-verify each release.

## Regeneration

```bash
python scripts/seed_demo.py                    # default seed 42
python scripts/seed_demo.py --contracts 500    # larger demo
```
Determinism is test-enforced (`test_generator.py`).

## Planned packs

US CECL pack (separate from IFRS 9), insurance, wealth/asset management,
payments; treasury/ALM; tax provision detail; regulatory capital/RWA
illustrative outputs; ESG/climate data catalog. See roadmap.md.
