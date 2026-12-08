"""Build a synthetic run of the reconciliation and variance inventory.

Reads the taxonomy snapshot (which is a read of the workbook, not invented) and manufactures
one period of operating data on top of it: what each reconciliation compared, what broke,
how much the break is worth, when it was raised, who owns it and what state it is in. There
are no real postings behind a fabricated bank, so every row is synthetic; the file says so,
names its seed and states that it regenerates identically.

The arithmetic has to hold, or the screens built on it teach the wrong thing:

  * a period's `break_value` is the sum of the absolute differences of the breaks raised in
    that period, and each reconciliation's break value is the sum of its own lines;
  * the tower totals for a period are the sums of the reconciliations, to the dollar;
  * only the three most recent periods carry line-level breaks, so the ageing buckets have
    real carried-over items rather than a single 0-30 bucket. Earlier periods are aggregate.

Amounts are whole Canadian dollars. Comparatives are quarter on quarter and year on year;
the percentages are not stored here, they are computed by the server from these values.

    python databricks/wireframes/build_process_activity.py

Writes apps/volt-console/server/knowledge/taxonomy/process_activity.json.
"""

from __future__ import annotations

import hashlib
import json
import os
import sys
from datetime import date, timedelta

SEED = 20261208
AS_OF = date(2026, 12, 8)

PERIODS = [
    "2025-Q1", "2025-Q2", "2025-Q3", "2025-Q4",
    "2026-Q1", "2026-Q2", "2026-Q3", "2026-Q4",
]
CURRENT = "2026-Q4"
# Only these carry line-level breaks. The rest are aggregate, which is what a snapshot of an
# operating book looks like: the current and recent periods are open, older ones are closed.
BREAK_PERIODS = ["2026-Q2", "2026-Q3", "2026-Q4"]

# Value compared per quarter, in Canadian dollars, by tower. A G-SIB treasury reconciles tens
# of billions a quarter; a wealth subledger reconciles far less. These set the scale only.
TOWER_SCALE = {
    "TRE": 61_400_000_000,
    "R2R": 44_800_000_000,
    "REG": 23_100_000_000,
    "A2R": 12_600_000_000,
    "TAX": 9_300_000_000,
    "PCV": 8_200_000_000,
    "S2P": 6_400_000_000,
    "IR": 4_100_000_000,
    "RDA": 3_200_000_000,
    "OPS": 2_600_000_000,
    "WIS": 1_300_000_000,
    "FPA": 940_000_000,
}

# How much of a tower's compared value a single reconciliation carries. Transaction matching
# and balances move the most lines; controls and zero-balance checks move few.
PATTERN_WEIGHT = {
    "TXN": 4.0, "BAL": 3.0, "POS": 2.5, "TIE": 2.0, "RCALC": 1.5,
    "MAP": 1.2, "RF": 1.2, "CTL": 0.8, "ZERO": 0.6,
}

SIDE_A = {
    "TXN": "Subledger transaction",
    "BAL": "GL account balance",
    "POS": "Position or holding",
    "TIE": "Reporting line",
    "RCALC": "Recomputed amount",
    "MAP": "Mapped account",
    "RF": "Roll-forward balance",
    "CTL": "Control total",
    "ZERO": "Zero-balance account",
}
SIDE_B = {
    "TXN": "Bank or counterparty record",
    "BAL": "Supporting schedule",
    "POS": "Custodian or desk record",
    "TIE": "Source system extract",
    "RCALC": "Rule engine output",
    "MAP": "Target chart of accounts",
    "RF": "Opening balance plus movement",
    "CTL": "Independent control total",
    "ZERO": "Expected nil balance",
}

ROOT_CAUSE = {
    "timing": [
        "Cleared the following business day at the counterparty",
        "Settlement date differs from the trade date in the feed",
        "Payment in transit at the period cut-off",
        "Custodian posted on the next value date",
    ],
    "adjustment required": [
        "Fee accrual not booked in the subledger",
        "Manual journal posted to the wrong cost centre",
        "FX revaluation not run for the position",
        "Allocation driver changed without a rerun",
    ],
    "investigate": [
        "Unexplained difference above tolerance with no matching record",
        "Duplicate feed record from the interface",
        "Mapping to the target chart of accounts is missing",
        "Amount is a multiple of a known rounding rule but larger than the tolerance",
    ],
}

VARIANCE_DRIVERS = [
    "Volume", "Rate", "Mix", "FX translation", "Timing", "One-off item",
    "Accrual true-up", "New product", "Client attrition", "Indexation",
]


def h(*parts: object) -> int:
    """A stable hash, so the file regenerates byte for byte."""
    raw = "|".join(str(p) for p in (SEED,) + parts).encode("utf-8")
    return int(hashlib.sha256(raw).hexdigest()[:12], 16)


def pick(*parts: object, lo: int, hi: int) -> int:
    return lo + h(*parts) % (hi - lo + 1)


def choose(options: list[str], *parts: object) -> str:
    return options[h(*parts) % len(options)]


def split(total: int, parts: int, *key: object) -> list[int]:
    """Split an integer into `parts` positive integers that sum to it exactly."""
    if parts <= 0:
        return []
    if total < parts:
        return [1] * total + [0] * (parts - total) if total < parts else [1] * parts
    base = total // parts
    out = [base] * parts
    out[0] += total - base * parts
    for i in range(parts):
        jitter_key = key + (i,)
        shift = (h(*jitter_key) % 7) - 3
        move = min(shift, out[i] - 1) if out[i] > 1 else 0
        if move:
            out[i] -= move
            out[(i + 1) % parts] += move
    assert sum(out) == total
    return out


def quarter_growth(index: int, season: str) -> float:
    trend = 1.0 + 0.009 * index
    seasonal = {"Q1": 0.975, "Q2": 1.002, "Q3": 0.996, "Q4": 1.031}[season]
    return trend * seasonal


def build() -> dict:
    here = os.path.dirname(os.path.abspath(__file__))
    root = os.path.abspath(os.path.join(here, "..", ".."))
    taxonomy_path = os.path.join(
        root, "apps", "volt-console", "server", "knowledge", "taxonomy", "recon_variance.json"
    )
    with open(taxonomy_path, encoding="utf-8") as handle:
        taxonomy = json.load(handle)

    recons = taxonomy["reconciliations"]
    variances = taxonomy["variances"]
    by_tower: dict[str, list[dict]] = {}
    for row in recons:
        by_tower.setdefault(row["tower_code"], []).append(row)

    towers: list[dict] = []
    breaks: list[dict] = []
    recon_breaks: dict[tuple[str, str], dict] = {}

    for code in sorted(by_tower):
        rows = by_tower[code]
        weights = [PATTERN_WEIGHT.get(r["agent_pattern"], 1.0) for r in rows]
        weight_sum = sum(weights) or 1.0
        scale = TOWER_SCALE.get(code, 1_500_000_000)

        quarters = []
        for index, period in enumerate(PERIODS):
            season = period[-2:]
            noise = pick("value", code, period, lo=972, hi=1028) / 1000.0
            value = int(round(scale * quarter_growth(index, season) * noise))
            quarters.append({"period": period, "value_compared": value, "break_count": 0, "break_value": 0})

        quarter_index = {q["period"]: q for q in quarters}

        # Every quarter carries a break series, because a comparative with no prior period is
        # not a comparative. Only the recent quarters keep line-level detail.
        for period in PERIODS:
            value = quarter_index[period]["value_compared"]
            # Each reconciliation's share of the quarter, so the shares add back to the tower.
            shares = [int(round(value * w / weight_sum)) for w in weights]
            shares[-1] += value - sum(shares)

            period_breaks = 0
            period_value = 0
            for row, share in zip(rows, shares):
                pattern = row["agent_pattern"]
                # Roughly half of the reconciliations break in a given quarter, and a P1 is
                # likelier to raise something than a P3.
                threshold = {"P1": 600, "P2": 545, "P3": 470}.get(row["priority"], 500)
                roll = pick("raises", code, period, row["rec_id"], lo=1, hi=1000)
                if roll > threshold:
                    if period in BREAK_PERIODS:
                        recon_breaks[(row["rec_id"], period)] = {"break_count": 0, "break_value": 0}
                    continue

                # Mostly single breaks; a genuine mess is three or four.
                shape = pick("count-shape", code, period, row["rec_id"], lo=1, hi=100)
                count = 1 if shape <= 55 else 2 if shape <= 85 else 3 if shape <= 96 else 4
                # Break value as a fraction of what this reconciliation compared.
                rate_bp = pick("rate", code, period, row["rec_id"], lo=8, hi=260)
                break_value = max(count, int(round(share * rate_bp / 10_000)))
                amounts = split(break_value, count, "split", code, period, row["rec_id"])

                period_breaks += count
                period_value += break_value
                if period not in BREAK_PERIODS:
                    continue
                recon_breaks[(row["rec_id"], period)] = {"break_count": count, "break_value": break_value}

                # Status and age. A break cannot be older than the day it was raised on one
                # hand, and a break raised in Q2 is at least 161 days old at this snapshot on
                # the other, so the period constrains the age and the ageing buckets fill from
                # carried-over items rather than all sitting in 0-30.
                status_roll = pick("status", row["rec_id"], period, lo=1, hi=100)
                if period == "2026-Q2":
                    status = "cleared" if status_roll <= 88 else ("escalated" if status_roll > 96 else "open")
                    age = pick("age", row["rec_id"], period, lo=163, hi=250) if status == "cleared" else pick("age", row["rec_id"], period, lo=161, hi=252)
                elif period == "2026-Q3":
                    status = "cleared" if status_roll <= 74 else ("escalated" if status_roll > 93 else "open")
                    if status == "cleared":
                        age = pick("age", row["rec_id"], period, lo=75, hi=160)
                    else:
                        age = pick("age-q3", row["rec_id"], period, lo=71, hi=90) if pick("age-q3-shape", row["rec_id"], period, lo=1, hi=100) <= 40 else pick("age-q3b", row["rec_id"], period, lo=91, hi=158)
                else:
                    status = "cleared" if status_roll <= 34 else ("escalated" if status_roll > 92 else "open")
                    if status == "cleared":
                        age = pick("age", row["rec_id"], period, lo=5, hi=66)
                    else:
                        shape_age = pick("age-q4-shape", row["rec_id"], period, lo=1, hi=100)
                        age = (
                            pick("age-q4a", row["rec_id"], period, lo=1, hi=30) if shape_age <= 65
                            else pick("age-q4b", row["rec_id"], period, lo=31, hi=60) if shape_age <= 87
                            else pick("age-q4c", row["rec_id"], period, lo=61, hi=68)
                        )

                for n, amount in enumerate(amounts, start=1):
                    classification_roll = pick("class", row["rec_id"], period, n, lo=1, hi=100)
                    # Timing is likelier where two records of the same transaction are compared;
                    # an adjustment is likelier on a balance or a mapping.
                    timing_edge = 48 if pattern in ("TXN", "POS", "RF") else 30
                    if classification_roll <= timing_edge:
                        classification = "timing"
                    elif classification_roll <= 80:
                        classification = "adjustment required"
                    else:
                        classification = "investigate"

                    sign = -1 if pick("sign", row["rec_id"], period, n, lo=1, hi=100) <= 46 else 1
                    multiplier = pick("mult", row["rec_id"], period, n, lo=3, hi=48)
                    side_a = amount * multiplier
                    side_b = side_a - sign * amount
                    age_days = min(age + n - 1, 252)
                    raised = AS_OF - timedelta(days=age_days)

                    breaks.append(
                        {
                            "break_id": f"BRK-{period.replace('20', '', 1).replace('-', '')}-{row['rec_id'][4:]}-{n}",
                            "rec_id": row["rec_id"],
                            "tower_code": code,
                            "category": row["category"],
                            "pattern": pattern,
                            "priority": row["priority"],
                            "period": period,
                            "raised_on": raised.isoformat(),
                            "age_days": age_days,
                            "side_a": SIDE_A.get(pattern, "Balance"),
                            "side_b": SIDE_B.get(pattern, "Supporting record"),
                            "amount_a": side_a,
                            "amount_b": side_b,
                            "difference": abs(side_a - side_b),
                            "higher_side": "a" if side_a > side_b else "b",
                            "classification": classification,
                            "status": status,
                            "owner": row.get("first_line_owner") or f"{code} controller",
                            "root_cause": choose(ROOT_CAUSE[classification], "cause", row["rec_id"], period, n),
                            "line_key": f"{pattern}-{code}-{pick('key', row['rec_id'], period, n, lo=10000, hi=99999)}",
                        }
                    )

            quarter_index[period]["break_count"] = period_breaks
            quarter_index[period]["break_value"] = period_value

        towers.append({"code": code, "tower": rows[0].get("tower", code), "quarters": quarters})

    # The arithmetic that the screens rely on, checked here rather than trusted downstream.
    for tower in towers:
        rows = by_tower[tower["code"]]
        for quarter in tower["quarters"]:
            if quarter["period"] not in BREAK_PERIODS:
                continue
            from_rows = sum(
                b["difference"] for b in breaks
                if b["tower_code"] == tower["code"] and b["period"] == quarter["period"]
            )
            from_recons = sum(
                recon_breaks[(r["rec_id"], quarter["period"])]["break_value"] for r in rows
            )
            if from_rows != quarter["break_value"] or from_recons != quarter["break_value"]:
                sys.exit(
                    f"break value does not tie for {tower['code']} {quarter['period']}: "
                    f"rows {from_rows} recons {from_recons} tower {quarter['break_value']}"
                )

    # Variance cases: one per variance analysis, with the comparatives a reviewer asks for.
    variance_cases = []
    for row in variances:
        code = row["tower_code"]
        scale = TOWER_SCALE.get(code, 1_500_000_000) / 12.0
        actual = int(round(scale * pick("actual", row["var_id"], lo=6, hi=42) / 100.0))
        yoy_bp = pick("yoy", row["var_id"], lo=-2100, hi=2600)
        qoq_bp = pick("qoq", row["var_id"], lo=-1200, hi=1400)
        plan_bp = pick("plan", row["var_id"], lo=-1800, hi=1800)
        prior_year = max(1, int(round(actual * 10_000 / (10_000 + yoy_bp))))
        prior_quarter = max(1, int(round(actual * 10_000 / (10_000 + qoq_bp))))
        plan = max(1, int(round(actual * 10_000 / (10_000 + plan_bp))))
        # Three distinct drivers, ranked by a hash of the analysis, so nothing repeats and the
        # file regenerates identically.
        drivers = sorted(VARIANCE_DRIVERS, key=lambda name: h("driver", row["var_id"], name))[:3]
        variance_cases.append(
            {
                "var_id": row["var_id"],
                "tower_code": code,
                "tower": row.get("tower", code),
                "variance_type": row["variance_type"],
                "analysis": row["variance_analysis"],
                "audience": row["audience"],
                "owner": row["owner"],
                "frequency": row["frequency"],
                "period": CURRENT,
                "actual": actual,
                "prior_quarter": prior_quarter,
                "prior_year": prior_year,
                "plan": plan,
                "drivers": drivers,
            }
        )

    totals = {
        "recon_periods": len(recon_breaks),
        "reconciliations_raising": len({row["rec_id"] for row in breaks}),
        "breaks": len(breaks),
        "variance_cases": len(variance_cases),
        "periods": len(PERIODS),
    }

    return {
        "generated": AS_OF.isoformat(),
        "as_of": AS_OF.isoformat(),
        "seed": SEED,
        "synthetic": True,
        "currency": "CAD",
        "unit": "whole Canadian dollars",
        "periods": PERIODS,
        "current_period": CURRENT,
        "line_level_periods": BREAK_PERIODS,
        "note": (
            "Synthetic operating data over the reconciliation and variance inventory. No real "
            "posting exists behind any figure; the file regenerates identically from its seed. "
            "Break value is the absolute difference between the two sides of a break, and tower "
            "totals are the sums of the reconciliation lines, so the screens can prove the tie."
        ),
        "source": "GSIB_MASTER RECVARIANCE_INVENTORY_TAXONOMY.XLSX",
        "totals": totals,
        "towers": towers,
        "breaks": breaks,
        "variance_cases": variance_cases,
        "warnings": [],
    }


def main() -> None:
    payload = build()
    here = os.path.dirname(os.path.abspath(__file__))
    root = os.path.abspath(os.path.join(here, "..", ".."))
    target = os.path.join(
        root, "apps", "volt-console", "server", "knowledge", "taxonomy", "process_activity.json"
    )
    with open(target, "w", encoding="utf-8", newline="\n") as handle:
        json.dump(payload, handle, indent=1, ensure_ascii=False)
        handle.write("\n")
    print(f"wrote {target}")
    print(
        f"  {payload['totals']['breaks']} breaks over {payload['totals']['recon_periods']} recon-periods, "
        f"{payload['totals']['variance_cases']} variance cases, {payload['totals']['periods']} quarters"
    )


if __name__ == "__main__":
    main()
