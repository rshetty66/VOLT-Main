"""Synthetic demonstration data pack: retail banking finance foundation.

All data is SYNTHETIC. No real customer, account, employee, or bank
transaction data is used anywhere in this pack. Generation is deterministic
for a fixed seed so tests and demos are reproducible.

Canonical grain summary (full dictionary in docs/data-packs.md):
- fact_gl_balance       one row per period x entity x account x currency
- fact_journal_header   one row per journal; lines in fact_journal_line
- fact_mortgage_contract one row per synthetic mortgage
- fact_business_event   product lifecycle events (origination, accrual, ...)
- fact_accounting_event business event -> accounting event via a rule version
- fact_recon_item       reconciliation items with aging and root cause
- fact_budget           actual/budget/forecast by period, BU, product
- fact_cash             cash actual vs forecast by period and entity
- fact_ecl_exposure     IFRS 9-style stage/PD/LGD/EAD snapshot per period
- close_task            close calendar tasks with due/actual dates
- knowledge_item        governed knowledge metadata (policies, OSFI, tax, ESG)
- control_item          SOX-style control library entries
"""
from __future__ import annotations

import random
from dataclasses import dataclass, field

SYNTHETIC_LABEL = "Synthetic demonstration data - not real customer, account, or transaction data"

MONTHS = [
    ("2024-01", "2024-01-01", "2024-01-31"), ("2024-02", "2024-02-01", "2024-02-29"),
    ("2024-03", "2024-03-01", "2024-03-31"), ("2024-04", "2024-04-01", "2024-04-30"),
    ("2024-05", "2024-05-01", "2024-05-31"), ("2024-06", "2024-06-01", "2024-06-30"),
    ("2024-07", "2024-07-01", "2024-07-31"), ("2024-08", "2024-08-01", "2024-08-31"),
    ("2024-09", "2024-09-01", "2024-09-30"), ("2024-10", "2024-10-01", "2024-10-31"),
    ("2024-11", "2024-11-01", "2024-11-30"), ("2024-12", "2024-12-01", "2024-12-31"),
    ("2025-01", "2025-01-01", "2025-01-31"), ("2025-02", "2025-02-01", "2025-02-28"),
    ("2025-03", "2025-03-01", "2025-03-31"), ("2025-04", "2025-04-01", "2025-04-30"),
    ("2025-05", "2025-05-01", "2025-05-31"), ("2025-06", "2025-06-01", "2025-06-30"),
    ("2025-07", "2025-07-01", "2025-07-31"), ("2025-08", "2025-08-01", "2025-08-31"),
    ("2025-09", "2025-09-01", "2025-09-30"), ("2025-10", "2025-10-01", "2025-10-31"),
    ("2025-11", "2025-11-01", "2025-11-30"), ("2025-12", "2025-12-01", "2025-12-31"),
]

# Illustrative chart of accounts (compact but consistent)
COA = [
    ("1000", "Cash and due from banks", "asset", "Cash and equivalents"),
    ("1100", "Loans receivable - residential mortgages", "asset", "Loans"),
    ("1200", "Allowance for credit losses", "contra-asset", "Loans"),
    ("2000", "Deposits - personal demand", "liability", "Deposits"),
    ("2100", "Deposits - term", "liability", "Deposits"),
    ("3000", "Interest income - mortgages", "revenue", "Net interest income"),
    ("3100", "Interest expense - deposits", "expense", "Net interest income"),
    ("4000", "Fee income - servicing", "revenue", "Non-interest income"),
    ("4100", "Fee income - penalties", "revenue", "Non-interest income"),
    ("5000", "Salaries and benefits", "expense", "Operating expenses"),
    ("5100", "Technology and communication", "expense", "Operating expenses"),
    ("5200", "Professional fees", "expense", "Operating expenses"),
    ("5900", "Provision for credit losses", "expense", "Credit loss expense"),
    ("6000", "Income tax expense - current", "expense", "Tax"),
    ("6100", "Income tax expense - deferred", "expense", "Tax"),
]

ACCOUNTING_EVENT_RULES = {
    # rule_id: (name, effective_from, version, debit_account, credit_account)
    "R-MORT-ORIG-001": ("Mortgage origination funding", "2024-01-01", "v1",
                        "1100", "2000"),
    "R-MORT-ACCR-001": ("Mortgage interest accrual", "2024-01-01", "v1",
                        "3000", "1100"),
    "R-MORT-PAY-001": ("Mortgage payment receipt", "2024-01-01", "v1",
                       "1000", "1100"),
    "R-MORT-DELQ-001": ("Delinquency stage transfer (ECL review)", "2024-01-01", "v1",
                        "5900", "1200"),
    "R-MORT-MOD-001": ("Contract modification re-measurement", "2024-06-01", "v1",
                       "1100", "5900"),
    "R-MORT-WOFF-001": ("Write-off", "2024-01-01", "v1",
                        "1200", "1100"),
    "R-MORT-PAYOFF-001": ("Payoff / release", "2024-01-01", "v1",
                          "2000", "1100"),
}


@dataclass
class DataPackParams:
    seed: int = 42
    n_entities: int = 2
    periods: int = 24
    n_contracts: int = 120
    anomaly_rate: float = 0.06  # share of recon breaks / late journals / missing mappings
    currency: str = "CAD"


@dataclass
class DataPack:
    params: DataPackParams
    tables: dict[str, list[dict]] = field(default_factory=dict)

    def table_names(self) -> list[str]:
        return sorted(self.tables.keys())


def generate_pack(params: DataPackParams | None = None) -> DataPack:
    """Generate the full banking demo pack deterministically."""
    p = params or DataPackParams()
    rng = random.Random(p.seed)
    t: dict[str, list[dict]] = {}

    # ---- dimensions -------------------------------------------------
    entities = []
    for i in range(p.n_entities):
        entities.append({
            "entity_id": f"ENT-{i+1:03d}",
            "entity_name": f"Northbridge Bank {p.currency} Operations {i+1}" if i == 0
            else f"Northbridge Wealth Holdings {i+1}",
            "country": "CA",
            "functional_currency": p.currency,
        })
    t["dim_legal_entity"] = entities

    bus = []
    bu_names = ["Retail Banking", "Commercial Banking", "Wealth Management", "Treasury"]
    for i, name in enumerate(bu_names[: max(2, p.n_entities + 2)]):
        bus.append({
            "bu_id": f"BU-{i+1:03d}",
            "bu_name": name,
            "entity_id": entities[i % len(entities)]["entity_id"],
        })
    t["dim_business_unit"] = bus

    products = [
        {"product_id": "PRD-001", "product_name": "Fixed-rate residential mortgage", "product_type": "lending"},
        {"product_id": "PRD-002", "product_name": "Variable-rate residential mortgage", "product_type": "lending"},
        {"product_id": "PRD-003", "product_name": "Personal demand deposit", "product_type": "deposits"},
        {"product_id": "PRD-004", "product_name": "Personal term deposit", "product_type": "deposits"},
        {"product_id": "PRD-005", "product_name": "SME operating line", "product_type": "lending"},
        {"product_id": "PRD-006", "product_name": "Interac e-Transfer service", "product_type": "payments"},
    ]
    t["dim_product"] = products

    t["dim_cost_centre"] = [
        {"cc_id": f"CC-{i+1:03d}", "cc_name": name,
         "entity_id": entities[i % len(entities)]["entity_id"]}
        for i, name in enumerate(["Finance", "Risk", "Technology", "Branch Network", "Operations"])
    ]

    periods = [
        {"period_id": pid, "year": int(pid[:4]), "month": int(pid[5:7]),
         "start_date": s, "end_date": e, "fiscal_year": pid[:4]}
        for pid, s, e in MONTHS[: p.periods]
    ]
    t["dim_period"] = periods

    t["dim_account"] = [
        {"account_id": a, "account_name": n, "account_type": ty, "fs_line": fs}
        for a, n, ty, fs in COA
    ]

    t["dim_fx_rate"] = [
        {"period_id": pid, "currency": "USD", "rate_to_cad": round(1.33 + 0.02 * ((k % 7) - 3), 4),
         "rate_type": "average"}
        for k, pid in enumerate([q["period_id"] for q in periods])
    ]

    # ---- journal / GL ----------------------------------------------
    period_ids = [q["period_id"] for q in periods]
    gl, jh, jl = [], [], []
    journal_seq = 0
    line_seq = 0
    for pid in period_ids:
        month_idx = period_ids.index(pid)
        for e in entities:
            # GL balances per account with a mild trend + seasonality
            for acct in COA:
                base = {
                    "1000": 40_000_000, "1100": 850_000_000, "1200": -6_500_000,
                    "2000": 520_000_000, "2100": 300_000_000, "3000": 3_600_000,
                    "3100": -1_400_000, "4000": 480_000, "4100": 65_000,
                    "5000": -2_100_000, "5100": -820_000, "5200": -150_000,
                    "5900": -620_000, "6000": -310_000, "6100": -90_000,
                }[acct[0]]
                growth = 1.0 + 0.004 * month_idx
                seasonal = 1.0 + 0.03 * ((month_idx % 12) / 11.0 - 0.5)
                amt = round(base * growth * seasonal * rng.uniform(0.97, 1.03), 2)
                gl.append({"period_id": pid, "entity_id": e["entity_id"],
                           "account_id": acct[0], "currency": p.currency,
                           "amount": amt})
            # a handful of journals per period; some late / unposted (anomalies)
            n_journals = 4
            for _ in range(n_journals):
                journal_seq += 1
                late = rng.random() < p.anomaly_rate
                status = "posted" if not late else rng.choice(["posted", "pending"])
                src = rng.choice(["loan-sys", "core-banking", "manual", "fpna"])
                cat = rng.choice(["recurring", "event-driven", "manual-adjust"])
                jid = f"JRNL-{journal_seq:06d}"
                acct_pair = rng.choice([("3000", "1100"), ("5000", "1000"),
                                        ("3100", "2000"), ("4000", "1000"),
                                        ("5900", "1200")])
                amt = round(rng.uniform(5_000, 900_000), 2)
                jh.append({
                    "journal_id": jid, "period_id": pid,
                    "entity_id": e["entity_id"], "source_system": src,
                    "journal_category": cat, "status": status,
                    "created_day": rng.randint(1, 28),
                    "late_flag": int(late),
                    "missing_mapping": int(rng.random() < p.anomaly_rate * 0.5),
                })
                for dr_cr, acct in (("DR", acct_pair[0]), ("CR", acct_pair[1])):
                    line_seq += 1
                    jl.append({"line_id": f"JL-{line_seq:07d}", "journal_id": jid,
                               "account_id": acct, "dr_cr": dr_cr, "amount": amt})
    t["fact_gl_balance"] = gl
    t["fact_journal_header"] = jh
    t["fact_journal_line"] = jl

    # ---- mortgage lifecycle ----------------------------------------
    contracts, events, acct_events = [], [], []
    event_seq = 0
    acct_seq = 0
    segments = ["mass-market", "affluent", "small-business"]
    for c in range(p.n_contracts):
        cid = f"MRTG-{c+1:05d}"
        ent = entities[c % len(entities)]["entity_id"]
        prod = products[c % 2]["product_id"]  # mortgages only for lifecycle demo
        orig_period = period_ids[rng.randrange(max(1, len(period_ids) - 4))]
        principal = round(rng.uniform(180_000, 1_200_000), 2)
        rate = round(rng.uniform(0.039, 0.062), 4)
        seg = segments[c % len(segments)]
        contracts.append({
            "contract_id": cid, "entity_id": ent, "product_id": prod,
            "customer_segment": seg, "origination_period": orig_period,
            "principal_amount": principal, "annual_rate": rate,
            "status": "active",
        })
        # lifecycle events
        lifecycle = ["origination_funded", "monthly_accrual", "payment_received"]
        roll = rng.random()
        if roll < 0.08:
            lifecycle += ["delinquency_stage_transfer", "write_off"]
            contracts[-1]["status"] = "written_off"
        elif roll < 0.16:
            lifecycle += ["delinquency_stage_transfer", "modification"]
            contracts[-1]["status"] = "modified"
        elif roll < 0.24:
            lifecycle += ["payoff"]
            contracts[-1]["status"] = "paid_off"
        for ev_type in lifecycle:
            event_seq += 1
            eid = f"BEV-{event_seq:07d}"
            if ev_type == "origination_funded":
                amt, period = principal, orig_period
            elif ev_type == "monthly_accrual":
                amt = round(principal * rate / 12, 2)
                period = orig_period
            elif ev_type == "payment_received":
                amt = round(principal * rate / 12 + principal / (25 * 12), 2)
                period = orig_period
            else:
                amt = round(principal * rng.uniform(0.01, 0.05), 2)
                period = period_ids[min(len(period_ids) - 1, period_ids.index(orig_period) + 2)]
            events.append({
                "event_id": eid, "contract_id": cid, "event_type": ev_type,
                "event_period": period, "amount": amt,
                "source_system": "loan-sys", "processed_period": period,
            })
            rule_id = {
                "origination_funded": "R-MORT-ORIG-001",
                "monthly_accrual": "R-MORT-ACCR-001",
                "payment_received": "R-MORT-PAY-001",
                "delinquency_stage_transfer": "R-MORT-DELQ-001",
                "modification": "R-MORT-MOD-001",
                "write_off": "R-MORT-WOFF-001",
                "payoff": "R-MORT-PAYOFF-001",
            }[ev_type]
            acct_seq += 1
            acct_events.append({
                "acct_event_id": f"AEV-{acct_seq:07d}", "event_id": eid,
                "rule_id": rule_id, "rule_version": "v1",
                "accounting_effect_period": period, "status": "simulated",
            })
    t["fact_mortgage_contract"] = contracts
    t["fact_business_event"] = events
    t["fact_accounting_event"] = acct_events

    # ---- reconciliations -------------------------------------------
    recon = []
    recon_types = ["GL-to-subledger", "nostro", "suspense", "intercompany"]
    root_causes = ["timing", "missing-mapping", "rate-stale", "duplicate", "manual-error", None]
    rid = 0
    for pid in period_ids:
        for rt in recon_types:
            n_items = rng.randint(2, 5)
            for _ in range(n_items):
                rid += 1
                brk = rng.random() < 0.22
                cause = rng.choice([rc for rc in root_causes if rc]) if brk and rng.random() < p.anomaly_rate / 0.06 * 0.5 else ("timing" if brk else None)
                recon.append({
                    "recon_id": f"RCN-{rid:06d}", "period_id": pid,
                    "recon_type": rt,
                    "account_id": rng.choice(["1000", "1100", "2000", "5200"]),
                    "status": "break" if brk else "matched",
                    "age_days": rng.randint(1, 45) if brk else 0,
                    "root_cause": cause,
                    "evidence_status": "pending" if brk else "complete",
                    "preparer": "demo-preparer", "reviewer": "demo-reviewer",
                })
    t["fact_recon_item"] = recon

    # ---- planning: actual / budget / forecast ------------------------
    bud = []
    for pid in period_ids:
        mi = period_ids.index(pid)
        for bu in bus:
            for prod in products[:4]:
                rev_actual = round(250_000 * (1 + 0.01 * mi) * rng.uniform(0.9, 1.1), 2)
                bud.append({"period_id": pid, "bu_id": bu["bu_id"],
                            "product_id": prod["product_id"],
                            "scenario": "actual", "revenue": rev_actual,
                            "expense": round(rev_actual * rng.uniform(0.55, 0.8), 2)})
                bud.append({"period_id": pid, "bu_id": bu["bu_id"],
                            "product_id": prod["product_id"],
                            "scenario": "budget",
                            "revenue": round(rev_actual * rng.uniform(0.95, 1.06), 2),
                            "expense": round(rev_actual * rng.uniform(0.6, 0.75), 2)})
                if mi >= len(period_ids) - 3:
                    bud.append({"period_id": pid, "bu_id": bu["bu_id"],
                                "product_id": prod["product_id"],
                                "scenario": "forecast",
                                "revenue": round(rev_actual * rng.uniform(0.97, 1.03), 2),
                                "expense": round(rev_actual * rng.uniform(0.58, 0.78), 2)})
    t["fact_budget"] = bud

    # ---- cash --------------------------------------------------------
    t["fact_cash"] = [
        {"period_id": pid, "entity_id": e["entity_id"],
         "cash_actual": round(38_000_000 * (1 + 0.005 * mi) * rng.uniform(0.95, 1.05), 2),
         "cash_forecast": round(38_000_000 * (1 + 0.005 * mi) * rng.uniform(0.92, 1.08), 2),
         "undrawn_facility": round(10_000_000 * rng.uniform(0.8, 1.2), 2)}
        for mi, pid in enumerate(period_ids) for e in entities
    ]

    # ---- ECL snapshot (IFRS 9-style, illustrative only) --------------
    ecl = []
    model_version = "ecl-demo-v1.2"
    for pid in period_ids[-6:]:
        for c in contracts:
            if c["status"] == "paid_off":
                continue
            stage = 1
            if c["status"] in ("modified",):
                stage = 2
            if c["status"] == "written_off":
                stage = 3
            pd_ = round({1: 0.004, 2: 0.035, 3: 0.85}[stage] * rng.uniform(0.8, 1.25), 5)
            lgd = round(rng.uniform(0.25, 0.45), 4)
            ead = c["principal_amount"] if stage < 3 else round(c["principal_amount"] * rng.uniform(0.1, 0.4), 2)
            ecl_amt = round(pd_ * lgd * ead, 2)
            ecl.append({
                "exposure_id": f"EXP-{c['contract_id']}", "as_of_period": pid,
                "contract_id": c["contract_id"], "stage": stage,
                "pd": pd_, "lgd": lgd, "ead": ead, "ecl": ecl_amt,
                "model_version": model_version,
                "overlay_amount": round(ecl_amt * rng.uniform(0, 0.08), 2) if rng.random() < 0.1 else 0.0,
                "scenario": "baseline",
            })
    t["fact_ecl_exposure"] = ecl

    # ---- close calendar ---------------------------------------------
    tasks = []
    task_names = [("Trial balance review", 3), ("Intercompany elimination", 4),
                  ("Recon sign-off", 5), ("Journal approval sweep", 2),
                  ("Flux analysis", 6), ("ECL refresh", 7), ("Tax provision", 8)]
    tid = 0
    for pid in period_ids[-8:]:
        for name, due_day in task_names:
            tid += 1
            delay = rng.choice([0, 0, 0, 1, 2, 4])
            tasks.append({
                "task_id": f"TASK-{tid:04d}", "period_id": pid,
                "task_name": name, "owner_cc": "CC-001",
                "due_day": due_day, "actual_day": due_day + delay,
                "status": "late" if delay > 0 else "on_time",
            })
    t["close_task"] = tasks

    # ---- knowledge library (metadata + references, no copyrighted text)
    t["knowledge_item"] = _knowledge_items()
    t["control_item"] = _control_items()

    return DataPack(params=p, tables=t)


def _knowledge_items() -> list[dict]:
    """Governed knowledge metadata. References only - never redistributes
    copyrighted standard text. Sources verified 2026-11-28; re-verify each release."""
    items = [
        ("POL-IFRS9-001", "accounting-policy", "IFRS 9 Financial Instruments - classification, measurement, ECL (reference)", "IASB",
         "https://www.ifrs.org/issued-standards/list-of-standards/ifrs-9-financial-instruments/", "CA", "all lending products",
         "approved", "2018-01-01", None, "v1"),
        ("POL-INT-001", "internal-policy", "Illustrative internal policy: mortgage interest accrual - daily accrual, monthly posting", "Northbridge Bank (fictional)",
         None, "CA", "mortgages", "approved", "2024-01-01", None, "v1"),
        ("RULE-MORT-001", "accounting-rule", "Mortgage lifecycle accounting event rule set (illustrative)", "Northbridge Bank (fictional)",
         None, "CA", "mortgages", "approved", "2024-01-01", None, "v1"),
        ("REG-OSFI-CAR-001", "regulatory", "OSFI Capital Adequacy Requirements (CAR) Guideline - reference and applicability metadata", "OSFI",
         "https://www.osfi-bsif.gc.ca/en/guidance/guidance-library/capital-adequacy-requirements-car-guideline-2026", "CA", "FRFI",
         "reference", "2026-01-01", None, "2026-check"),
        ("REG-OSFI-E23-001", "regulatory", "OSFI Guideline E-23 Model Risk Management - reference", "OSFI",
         "https://www.osfi-bsif.gc.ca/en/guidance/guidance-library/guideline-e-23-model-risk-management-2027", "CA", "FRFI",
         "reference", "2027-01-01", None, "2026-check"),
        ("REG-OSFI-B15-001", "regulatory", "OSFI Guideline B-15 Climate Risk Management - reference", "OSFI",
         "https://www.osfi-bsif.gc.ca/en/guidance/guidance-library/climate-risk-management", "CA", "FRFI",
         "reference", "2024-01-01", None, "2026-check"),
        ("REG-OSFI-RET-001", "regulatory", "OSFI financial and corporate returns catalogue - reporting reference", "OSFI",
         "https://www.osfi-bsif.gc.ca/en/data-forms/reporting-returns", "CA", "FRFI",
         "reference", "2024-01-01", None, "2026-check"),
        ("TAX-CRA-001", "tax", "CRA corporation tax rates - reference", "CRA",
         "https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/corporations/corporation-tax-rates.html", "CA",
         "corporate income tax", "reference", "2024-01-01", None, "2026-check"),
        ("TAX-CRA-002", "tax", "GST/HST and QST for financial institutions - reference", "CRA",
         "https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/gst-hst-businesses/charge-collect-which-rate/financial-institutions.html",
         "CA", "indirect tax", "reference", "2024-01-01", None, "2026-check"),
        ("ESG-IFRS-S1S2-001", "esg", "IFRS S1/S2 Sustainability Disclosure Standards - reference; adoption varies by jurisdiction", "ISSB",
         "https://www.ifrs.org/sustainability/knowledge-hub/introduction-to-issb-and-ifrs-sustainability-disclosure-standards/", "CA",
         "sustainability reporting", "reference", "2024-01-01", None, "2026-check"),
        ("ESG-OSFI-B15-002", "esg", "OSFI B-15 climate data and scenario linkage note (illustrative internal mapping)", "Northbridge Bank (fictional)",
         None, "CA", "climate risk", "draft", "2025-07-01", None, "v1"),
        ("BAS-BCBS-001", "regulatory", "Basel Framework - reference index", "BIS",
         "https://www.bis.org/committees/bcbs/basel-framework", "global", "capital",
         "reference", "2024-01-01", None, "2026-check"),
    ]
    return [{
        "item_id": iid, "item_type": ty, "title": title, "source_org": org,
        "source_url": url, "jurisdiction": jur, "applicability": app,
        "owner": "finance-transformation-demo", "approval_status": status,
        "effective_from": eff_from, "effective_to": eff_to,
        "version": ver, "retrieved_date": "2026-11-28",
        "confidentiality": "public-reference" if url else "internal-illustrative",
        "implementation_status": "reference-only",
    } for iid, ty, title, org, url, jur, app, status, eff_from, eff_to, ver in items]


def _control_items() -> list[dict]:
    controls = [
        ("CTL-001", "Record-to-report", "Journals are approved before posting", "Unapproved or erroneous journals post to GL",
         "accuracy", "key", "automated", "each occurrence", "controller",
         "Sample journals; inspect approval workflow evidence"),
        ("CTL-002", "Record-to-report", "Reconciliation breaks aged > 30 days escalated", "Misstated balances persist undetected",
         "existence", "key", "manual", "monthly", "accounting-policy",
         "Inspect escalation emails and aging report for a sample month"),
        ("CTL-003", "Record-to-report", "Segregation of duties between preparer and reviewer", "One person can both prepare and approve",
         "rights-and-obligations", "key", "manual", "monthly", "sox-team",
         "Review system role assignments for conflicts"),
        ("CTL-004", "Plan-to-perform", "Budget submissions approved by BU head", "Unbudgeted spend enters the plan",
         "completeness", "non-key", "manual", "annually", "fpna",
         "Inspect approval records for sample BUs"),
        ("CTL-005", "Credit loss", "ECL model outputs reviewed against overlays before posting", "Impairment misstatement",
         "valuation", "key", "IT-dependent-manual", "quarterly", "risk",
         "Review quarterly ECL review pack and overlay approval"),
    ]
    return [{
        "control_id": cid, "process": proc, "control_objective": obj,
        "risk": risk, "assertion": assertion, "key_flag": kf,
        "nature": nature, "frequency": freq, "owner": owner,
        "test_procedure": test, "status": "design-effective (illustrative)",
    } for cid, proc, obj, risk, assertion, kf, nature, freq, owner, test in controls]
