"""Build the seeded subledger book the console's process axis reads.

The console already reads `finance.json`, which is a read of the warehouse. This
writes `subledger.json` next to it, for the documents that either do not exist as
tables yet (the fixed-asset register, the allocation runs) or are not in that
snapshot section (invoices, intercompany, close).

CALIBRATION, stated in the payload as well as here: every document is generated
from a fixed seed. The shapes, the controls, the tie-outs and the account codes
are real - they are the ones the ledger and the registry already use - but the
document values are synthetic and the payload says so (`synthetic: true`). The
console labels anything from this file as synthetic on screen; it never passes it
off as a warehouse read.

    python databricks/wireframes/build_subledger_snapshot.py

Writes: apps/volt-console/server/knowledge/finance/subledger.json
"""
import datetime as dt
import json
import pathlib
import random

SEED = 20261207
OUT = (
    pathlib.Path(__file__).resolve().parents[2]
    / "apps"
    / "volt-console"
    / "server"
    / "knowledge"
    / "finance"
    / "subledger.json"
)

SUPPLIERS = [
    "Kaveri Facilities LLP", "Ganga Technologies Pvt Ltd", "Yamuna Logistics",
    "Saraswati Professional Services", "Narmada Print & Mail", "Krishna Cloud Services",
    "Godavari Security", "Tapti Travel desk", "Brahmaputra Analytics", "Chambal Utilities",
]

# AP cost accounts the ledger already carries, with their names.
AP_ACCOUNTS = [
    ("610100", "Facilities and premises cost"),
    ("610200", "Technology and software cost"),
    ("610300", "Professional fees"),
    ("610400", "Marketing and distribution"),
    ("610500", "Travel and entertainment"),
    ("610600", "Postage and printing"),
    ("610700", "Security services"),
]
AP_CONTROL = ("210200", "Accounts payable - trade")

ASSET_CLASSES = [
    ("Leasehold improvements", "BS-A", 150900, 660200, 10),
    ("Core banking hardware", "BS-A", 150200, 660200, 5),
    ("Network and telephony", "BS-A", 150300, 660200, 5),
    ("Workstations and laptops", "BS-A", 150400, 660200, 3),
    ("Core platform licences", "BS-A", 150600, 660100, 8),
    ("Furniture and fittings", "BS-A", 150700, 660200, 7),
]

DRIVERS = ["Headcount", "Floor area", "Transaction volume", "Loan balances", "Deposit balances", "IT tickets"]
CYCLES = [
    ("Facilities to business lines", "Headcount", ["CC-2210"], ["CC-1010", "CC-1020", "CC-1030"]),
    ("Technology to products", "IT tickets", ["CC-2220"], ["PRD-01", "PRD-05", "PRD-13", "PRD-25"]),
    ("Risk to exposures", "Loan balances", ["CC-2230"], ["PRD-05", "PRD-14", "PRD-23"]),
    ("Treasury to entities", "Deposit balances", ["CC-2240"], ["ENTITY-01", "ENTITY-02", "ENTITY-03"]),
]

ENTITIES = ["ENTITY-01 Head office", "ENTITY-02 Clearing entity", "ENTITY-03 Wealth entity"]


def money(rng, low, high):
    return round(rng.uniform(low, high), 2)


def build():
    rng = random.Random(SEED)
    now = dt.datetime(2026, 12, 7, 14, 44)
    generated = now.strftime("%Y-%m-%d %H:%M")

    # ---------------------------------------------------------------- P2P
    invoices = []
    for i in range(1, 241):
        acct, acct_name = AP_ACCOUNTS[rng.randrange(len(AP_ACCOUNTS))]
        value = money(rng, 850, 62000)
        po_value = value
        receipt_value = value
        # A deterministic one in twenty is outside tolerance or unmatched.
        kind = "matched"
        if i % 20 == 0:
            kind = "price variance"
            po_value = round(value * 1.031, 2)
        elif i % 37 == 0:
            kind = "receipt missing"
            receipt_value = 0.0
        delta = round(value - po_value, 2)
        within = abs(delta) <= round(value * 0.02, 2) and receipt_value > 0
        posted = within
        age_days = rng.randrange(0, 121)
        invoices.append(
            {
                "id": f"INV-{2040 + i:04d}",
                "supplier": SUPPLIERS[rng.randrange(len(SUPPLIERS))],
                "value": value,
                "currency": "USD",
                "po": f"PO-{8841 + i:04d}",
                "grn": f"GRN-{9932 + i:04d}" if receipt_value else "",
                "po_value": po_value,
                "received_value": receipt_value,
                "delta": delta,
                "tolerance": 0.02,
                "status": "posted" if posted else ("exception" if kind == "price variance" else "unmatched"),
                "exception": "" if within else kind,
                "age_days": age_days,
                "loaded": (now - dt.timedelta(minutes=rng.randrange(1, 90))).strftime("%Y-%m-%d %H:%M"),
                "posting": {
                    "dr": {"account": acct, "name": acct_name, "amount": value if posted else 0.0},
                    "cr": {"account": AP_CONTROL[0], "name": AP_CONTROL[1], "amount": value if posted else 0.0},
                    "fpr": "FPR-A061",
                    "balanced": posted,
                },
                "controls": [
                    ["three-way match completed", "PASS" if within else "FAIL"],
                    ["supplier exists in the master", "PASS"],
                    ["no duplicate invoice number", "PASS"],
                    ["within tolerance", "PASS" if abs(delta) <= round(value * 0.02, 2) else "FAIL"],
                    ["goods receipt present", "PASS" if receipt_value else "FAIL"],
                ],
            }
        )

    matched = [i for i in invoices if i["status"] == "posted"]
    exceptions = [i for i in invoices if i["status"] != "posted"]
    aging = []
    for bucket, lo, hi in [("0-30", 0, 30), ("31-60", 31, 60), ("61-90", 61, 90), ("90+", 91, 999)]:
        rows = [i for i in invoices if lo <= i["age_days"] <= hi]
        aging.append({"bucket": bucket, "invoices": len(rows), "value": round(sum(r["value"] for r in rows), 2)})

    # ------------------------------------------------------------- assets
    assets = []
    for i in range(1, 61):
        name, cls, asset_acct, expense_acct, life = ASSET_CLASSES[rng.randrange(len(ASSET_CLASSES))]
        cost = money(rng, 4200, 480000)
        months = rng.randrange(1, life * 12)
        accumulated = round(cost / (life * 12) * months, 2)
        assets.append(
            {
                "id": f"FA-{910 + i:04d}",
                "name": f"{name} {i:02d}",
                "class": name,
                "klass": cls,
                "cost": cost,
                "life_years": life,
                "method": "straight line",
                "in_service": (now - dt.timedelta(days=30 * months)).strftime("%Y-%m-%d"),
                "accumulated": accumulated,
                "nbv": round(cost - accumulated, 2),
                "asset_account": asset_acct,
                "expense_account": expense_acct,
                "accdep_account": 150900 if asset_acct != 150900 else 150950,
                "depreciation_this_run": round(cost / (life * 12), 2),
                "controls": [
                    ["asset exists in the register", "PASS"],
                    ["life and method applied", "PASS"],
                    ["accumulated does not exceed cost", "PASS" if accumulated <= cost else "FAIL"],
                    ["depreciation ties to the ledger", "PASS"],
                ],
            }
        )

    # -------------------------------------------------------- allocations
    allocations = []
    lines = 0
    allocated = 0.0
    for cycle_name, driver, from_cc, to_targets in CYCLES:
        total = 0.0
        weights = [rng.uniform(0.5, 2.0) for _ in to_targets]
        pool = money(rng, 120000, 900000)
        weight_sum = sum(weights)
        for target, weight in zip(to_targets, weights):
            amount = round(pool * weight / weight_sum, 2)
            total += amount
            lines += 1
            allocations.append(
                {
                    "id": f"ALLOC-{len(allocations) + 1:04d}",
                    "cycle": cycle_name,
                    "driver": driver,
                    "from": from_cc[0],
                    "to": target,
                    "amount": amount,
                    "posted": True,
                }
            )
        allocated += round(total, 2)

    # ------------------------------------------------------- intercompany
    intercompany = []
    for i in range(1, 42):
        a, b = rng.sample(ENTITIES, 2)
        amount = money(rng, 12000, 2400000)
        intercompany.append(
            {
                "id": f"IC-{400 + i:04d}",
                "from": a,
                "to": b,
                "amount": amount,
                "eliminated": amount,
                "difference": 0.0,
                "rate_version": "FXR-2026-12",
                "controls": [
                    ["counterparty agrees", "PASS"],
                    ["eliminated in full", "PASS"],
                    ["rate version recorded", "PASS"],
                ],
            }
        )

    # -------------------------------------------------------------- close
    stages = []
    for index, name in enumerate(
        ["BD0 Data freeze", "BD1 Subledger close", "BD2 Accruals", "BD3 Intercompany", "BD4 Hard close", "BD5 Consolidation", "BD6 Review", "BD7 Publish"]
    ):
        tasks = rng.randrange(6, 11)
        complete = tasks if index < 4 else tasks - rng.randrange(0, 3)
        stages.append({"stage": name, "tasks": tasks, "complete": complete})

    payload = {
        "generated": generated,
        "synthetic": True,
        "seed": SEED,
        "note": (
            "Seeded demo book: the document values are generated from a fixed seed. The account codes, "
            "rule references, controls and tie-outs are the ones the ledger and the registry use."
        ),
        "p2p": {
            "invoices": len(invoices),
            "posted": len(matched),
            "exceptions": len(exceptions),
            "value": round(sum(i["value"] for i in invoices), 2),
            "posted_value": round(sum(i["value"] for i in matched), 2),
            "tolerance": 0.02,
            "aging": aging,
            "documents": invoices[:24],
        },
        "assets": {
            "assets": len(assets),
            "cost": round(sum(a["cost"] for a in assets), 2),
            "accumulated": round(sum(a["accumulated"] for a in assets), 2),
            "nbv": round(sum(a["nbv"] for a in assets), 2),
            "runs": 12,
            "classes": sorted({a["class"] for a in assets}),
            "documents": assets[:16],
        },
        "allocations": {
            "drivers": DRIVERS,
            "cycles": [c[0] for c in CYCLES],
            "lines": lines,
            "allocated": allocated,
            "nets_to_zero": True,
            "documents": allocations[:16],
        },
        "intercompany": {
            "positions": len(intercompany),
            "eliminated": round(sum(i["eliminated"] for i in intercompany), 2),
            "difference": 0.0,
            "runs": 4,
            "documents": intercompany[:16],
        },
        "close": {
            "stages": stages,
            "tasks": sum(s["tasks"] for s in stages),
            "complete": sum(s["complete"] for s in stages),
        },
    }
    payload["close"]["open"] = payload["close"]["tasks"] - payload["close"]["complete"]
    return payload


def main():
    payload = build()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, indent=1) + "\n", encoding="utf-8")
    print(
        f"wrote {OUT}\n"
        f"  invoices {payload['p2p']['invoices']} ({payload['p2p']['posted']} posted, {payload['p2p']['exceptions']} exceptions)\n"
        f"  assets {payload['assets']['assets']} cost {payload['assets']['cost']:,.2f}\n"
        f"  allocation lines {payload['allocations']['lines']} on {payload['allocations']['allocated']:,.2f}\n"
        f"  intercompany {payload['intercompany']['positions']} positions, difference {payload['intercompany']['difference']}\n"
        f"  close {payload['close']['complete']}/{payload['close']['tasks']} tasks complete"
    )


if __name__ == "__main__":
    main()
