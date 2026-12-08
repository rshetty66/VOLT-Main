# Bank reconciliation, variance analysis and attestation inventory

The full inventory a bank's corporate finance function needs before building reconciliation agents and variance-analysis
agents. The profile is a Canadian D-SIB with a US intermediate holding company (IHC) and a US national bank subsidiary,
modelled on public disclosures of a bank like BMO. Facts are as of 2026-12-08.

| File | What it is |
| --- | --- |
| `inventory.xlsx` | The workbook: Read_Me, Process_Map, Recon_Inventory, Variance_Inventory, Attestations, Summary, Codes, Sources |
| `inventory.json` | The same data for agent ingestion (one object per reconciliation, variance analysis and attestation) |
| `build_inventory.py` | Single source of truth. It validates the data and writes both files. |

## Counts

The inventory holds 329 reconciliations, 136 variance analyses and 44 attestations. They are mapped to 89 taxonomy items
and 26 bank extension processes.

| Code | Tower | Reconciliations | Variance analyses |
| --- | --- | ---: | ---: |
| R2R | Record to Report | 73 | 16 |
| A2R | Acquire to Retire | 19 | 5 |
| FPA | Financial Planning and Analysis | 17 | 34 |
| TRE | Treasury | 27 | 8 |
| TAX | Tax and Compliance | 21 | 7 |
| IR | Investor Relations | 7 | 7 |
| S2P | Source to Pay | 29 | 8 |
| PCV | Product Control and Valuation (bank extension) | 14 | 7 |
| REG | Regulatory Reporting, Capital and Liquidity (bank extension) | 41 | 17 |
| RDA | Risk and Finance Data, BCBS 239 (bank extension) | 25 | 15 |
| OPS | Banking Operations and Payments (bank extension) | 42 | 5 |
| WIS | Wealth and Insurance (bank extension) | 14 | 7 |
| | **Total** | **329** | **136** |

**Reconciliations by category:**

| Category | Count |
| --- | ---: |
| Transaction matching | 63 |
| Balance substantiation | 42 |
| Reference and master data | 36 |
| Regulatory return reconciliation | 31 |
| Report and disclosure tie-out | 30 |
| Subledger to GL | 27 |
| Interface and data completeness | 25 |
| Recalculation | 24 |
| Position and holdings | 21 |
| Roll-forward | 17 |
| Intercompany and eliminations | 13 |

**Variance analyses by type:**

| Type | Count |
| --- | ---: |
| Driver decomposition | 34 |
| Walk or roll-forward | 25 |
| Flux (period over period) | 24 |
| Actual vs plan or forecast | 22 |
| Anomaly and KPI monitoring | 19 |
| External benchmark | 5 |
| Model vs actual (backtest) | 4 |
| Regulatory edit and movement review | 3 |

**Reconciliations by priority:**

| Priority | Meaning | Count |
| --- | --- | ---: |
| P1 | ICFR key control or regulatory return input | 171 |
| P2 | Material operational control | 133 |
| P3 | Housekeeping | 25 |

## How it maps to the supplied process flows

- Every row carries a tower and an L2 process. The seven towers and their L2 names come from the supplied Finance
  Process Taxonomy, including its shared-service and retained split. The names are word for word except four spelling
  fixes: impairement to impairment, performance matrices to performance metrics, inquires to inquiries, and &Entry to
  & Entry.
- A bank needs processes the taxonomy does not hold, so five bank extension towers are added:
  - PCV: product control and valuation
  - REG: prudential and US regulatory returns
  - RDA: risk-finance data and BCBS 239
  - OPS: payments and banking operations
  - WIS: wealth and insurance
- Each extension process names the closest taxonomy item and a suggested delivery model.
- `Process_Map` counts the rows under every process. 107 processes are covered.
- 8 taxonomy items set policy or governance (budget policy, treasury policies and procedures, tax strategy and policy,
  regulatory filings sign-off). These are labelled "Policy item: none expected"; no recurring reconciliation or variance
  analysis is expected for them.

## How a row becomes an agent configuration

| Agent setting | Reconciliation row | Variance analysis row |
| --- | --- | --- |
| What to compare | Side A, Side B | Compared (actual vs) |
| Key or level | Match grain / key | Measures, Dimensions |
| Algorithm | Agent pattern (BAL, TXN, POS, CTL, RF, MAP, TIE, RCALC, ZERO) | Agent pattern (DRV, WALK, FLUX, FCST, BKT, BENCH, ANOM, EDIT) |
| Pass rule | Default tolerance approach | Default threshold approach |
| Schedule | Frequency | Frequency |
| Human in the loop | 1st-line owner, Reviewer / approver | Owner, Audience |
| Evidence routing | Attestations supported | Attestations supported |
| Data feeds | Side A, Side B | Inputs (data) |

**Suggested build order:**

1. Start with the four highest-volume patterns: BAL and TXN cover 152 of 329 reconciliations, and DRV and FLUX cover 60
   of 136 variance analyses.
2. Then build the tie-out pattern (TIE) for regulatory returns and disclosures.

The attestation sheet shows where evidence flows: account owner (ATT-11) to control owner (ATT-10) to the
sub-certification cascade (ATT-09) to the CEO and CFO certifications (ATT-01 to ATT-05). Regulatory attestations run
alongside: OSFI ATT-15 to ATT-19, CDIC ATT-20 and ATT-21, US ATT-26 to ATT-33.

Suggested exception-handling defaults for every reconciliation. The bank's reconciliation policy sets the real values:

- **Classify each break** as timing, adjustment required, or investigate.
- **Age open items** in buckets of 0-30, 31-60, 61-90 and 90+ days. Escalate at 60 and 90 days.
- **Block sign-off** while any difference is unexplained.
- **Dollar thresholds** come from the bank's materiality policy. None are set here.

## Reading the Basis column

| Basis | Meaning | Reconciliations | Variance analyses |
| --- | --- | ---: | ---: |
| REG | Tied to a regulation or regulator guidance that was located (see `Sources`) | 24 | 3 |
| STD | Required by an accounting standard (IFRS / IAS; US GAAP ASC for US entities) | 88 | 8 |
| IND | Industry practice for this bank profile | 217 | 125 |

On a variance row, STD means the standard requires that movement or reconciliation in the disclosures, for example
the ECL allowance, Level 3, provisions, pension, deferred tax and CSM roll-forwards. REG means the cited source requires
that analysis: VaR backtesting and the P&L attribution test (OSFI CAR Chapter 9), and the Pillar 3 key metrics
commentary (Basel DIS20). Comparisons to plan, forecast or prior period, and MD&A analysis, are IND. An IND variance row
can still cite a source; there the source sets the topic (a return or a ratio) but does not require the analysis.

The named bank's internal inventory is not public. IND rows are what a bank of this profile typically runs, not a
confirmed list of its controls.

## Caveats

1. Confirm regulatory applicability with the bank's compliance and regulatory reporting teams.
2. The 2016 FR Y-14 CFO attestation rule covered LISCC firms. Whether it applies to a Category III IHC is not confirmed.
3. Market risk internal-model tests (P&L attribution, VaR backtesting) apply only to desks approved for internal models.
4. The SEC daily reserve computation (Rule 15c3-3) had its compliance date extended to 30 June 2026. Later changes were
   not checked.
5. The OSFI Pillar 3 template names and any Pillar 3 attestation wording were not opened at source.
6. Sources were located by web search, and key facts were confirmed from the search excerpts. Several regulator pages
   could not be opened from this environment.
7. Frequencies, owners and priorities are defaults to tailor to the bank's policies and risk ratings.

## Regenerate

```bash
python3 build_inventory.py
```

The script exits with an error if any of these checks fails:

- an ID is duplicated;
- a row points to a process not in the taxonomy;
- a pattern, basis or priority code is unknown;
- a source or attestation reference does not resolve;
- a required field is empty;
- a REG-basis row has no source;
- an operational process has nothing mapped.

If LibreOffice is installed, it also stores the computed formula values so the counts show in viewers that do not
recalculate.
