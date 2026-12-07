#!/usr/bin/env python3
"""Build databricks/wireframe-data.json for the lifecycle-metro-map wireframes.

Reads the same registry CSVs the console parses in memory
(apps/volt-console/server/knowledge/gsib/*.csv) and emits one JSON document
with the full event catalogue, product master, stage master, cross-system key
matrix and precomputed registry counts. The wireframe template embeds this
document at __DATA__, so every count, list and dossier card in the wireframe
is registry-driven - nothing is hardcoded in the UI.

Run from the repo root:
    python databricks/wireframes/build_wireframe_data.py

Validates the registry's own invariants before writing (394 events, 26
product lines, 10 stages, 75 archetypes, 49 GAAP diffs of which 28 are
Material, stage totals 11/13/32/28/161/32/55/15/43/4) and fails loudly if the
workbook changed underneath the wireframe.
"""

from __future__ import annotations

import csv
import json
import pathlib
import sys

REPO = pathlib.Path(__file__).resolve().parents[2]
GSIB = REPO / "apps" / "volt-console" / "server" / "knowledge" / "gsib"
OUT = REPO / "databricks" / "wireframe-data.json"

EXPECTED = {
    "products": 26,
    "events": 394,
    "archetypes": 75,
    "diffs": 49,
    "materialDiffs": 28,
    "transients": 43,
    "interProduct": 49,
    "drivers": 84,
    "stageTotals": [11, 13, 32, 28, 161, 32, 55, 15, 43, 4],
}

# 'IFRS vs GAAP' workbook values -> the wireframe's gaapDifference union.
GAAP_MAP = {"Yes": "Material", "Minor": "Minor", "No": "Same"}

CONSUMPTION_COLS = [
    ("GL", "gl"),
    ("Consol", "consol"),
    ("Stat", "stat"),
    ("Mgt", "mgt"),
    ("Reg", "reg"),
    ("FP&A", "fpa"),
    ("Analytics", "analytics"),
    ("Ops", "ops"),
]


def read(name: str) -> list[dict[str, str]]:
    with open(GSIB / name, encoding="utf-8-sig", newline="") as fh:
        return list(csv.DictReader(fh))


def require(condition: bool, message: str) -> None:
    if not condition:
        sys.exit(f"wireframe data check failed: {message}")


def clean(value: str | None) -> str:
    return (value or "").strip()


def main() -> None:
    stages_rows = read("24_Lifecycle_Stages.csv")
    products_rows = read("23_Product_Master.csv")
    events_rows = read("25_Event_Catalogue.csv")
    arcs_rows = read("28_Accounting_Archetypes.csv")
    diffs_rows = read("29_IFRS_vs_US_GAAP_Diffs.csv")
    keys_rows = read("19_Cross_System_Key_Matrix.csv")
    trn_rows = read("31_Transient_Movements.csv")
    xpl_rows = read("32_Inter_Product_LOB.csv")
    drv_rows = read("33_FP_A_Drivers.csv")
    coa_rows = read("04_COA_Structure_9_Dim.csv")
    srcmap_rows = read("17_Dimension_Source_Map.csv")
    rules_rows = read("16_Dimension_Rules.csv")

    stages = [{"id": clean(r["STG_ID"]), "name": clean(r["Stage"])} for r in stages_rows]
    stage_ids = [s["id"] for s in stages]

    lines = [
        {
            "id": clean(r["PRD_ID"]),
            "name": clean(r["Product Group"]),
            "lobId": clean(r["LOB_ID"]),
            "lob": clean(r["Line of Business"]),
            "events": int(clean(r["Events"]) or 0),
        }
        for r in products_rows
    ]

    events = []
    for r in events_rows:
        raw_gap = clean(r["IFRS vs GAAP"])
        require(raw_gap in GAAP_MAP, f"{r['EVT_ID']}: unknown IFRS vs GAAP value {raw_gap!r}")
        events.append(
            {
                "evtId": clean(r["EVT_ID"]),
                "prdId": clean(r["PRD_ID"]),
                "lobId": clean(r["LOB_ID"]),
                "stgId": clean(r["STG_ID"]),
                "arcId": clean(r["ARC_ID"]),
                "fprId": clean(r["FPR_ID"]),
                "l3Id": clean(r["L3_ID"]),
                "title": clean(r["Transaction Event"]),
                "accountingEvent": clean(r["Accounting Event"]),
                "initiator": clean(r["Initiator"]),
                "balanceSheetClass": clean(r["Class"]),
                "ifrsEntry": clean(r["IFRS Entry"]),
                "usGaapEntry": clean(r["US GAAP Entry"]),
                "ifrsRef": clean(r["IFRS Ref"]),
                "usGaapRef": clean(r["US GAAP Ref"]),
                "gaapDifference": GAAP_MAP[raw_gap],
                "differenceNote": clean(r["Difference Note"]),
                "l1ToL6Path": [clean(r[f"L{i}"]) for i in range(1, 7)],
                "regReports": clean(r["Reg Reports / Feeds"]),
                "systemLineage": {
                    "temenos": clean(r["Temenos Transact"]),
                    "sapFpsl": clean(r["SAP (S/4HANA / FPSL / TB)"]),
                    "tsys": clean(r["TSYS (issuer/card)"]),
                    "murex": clean(r["Murex MX.3"]),
                    "primary": clean(r["Primary System"]),
                },
                "posting": {
                    "debitAccount": clean(r["Debit Account"]),
                    "debitAccountName": clean(r["Debit Account Name"]),
                    "creditAccount": clean(r["Credit Account"]),
                    "creditAccountName": clean(r["Credit Account Name"]),
                    "debitCoa": clean(r["Sample Dr COA String (9 dims)"]),
                    "creditCoa": clean(r["Sample Cr COA String (9 dims)"]),
                },
                "consumption": {key: clean(r[col]).upper() == "Y" for col, key in CONSUMPTION_COLS},
            }
        )
    events.sort(key=lambda e: int(e["evtId"].split("-")[1]))

    key_matrix = [
        {
            "keyId": clean(r["KEY_ID"]),
            "concept": clean(r["Key Concept"]),
            "temenosKey": clean(r["Temenos Key"]),
            "sapKey": clean(r["SAP Key"]),
            "tsysKey": clean(r["TSYS Key"]),
            "murexKey": clean(r["Murex Key"]),
            "masterJoinKey": clean(r["Master Join Key"]),
            "cardinality": clean(r["Cardinality"]),
            "pitfall": clean(r["Known Pitfall"]),
        }
        for r in keys_rows
    ]

    # Full S/4HANA 9-dimension COA stringing: structure, per-dimension source
    # systems, and the R/C/O/N required rules per account profile.
    rule_cols = ["Legal Entity", "Natural Account", "Product", "Business Unit / LOB", "Cost Centre",
                 "Project / Programme", "Intercompany Partner", "Geography", "Customer / Counterparty Segment"]
    coa = {
        "structure": [
            {
                "dim": int(clean(r["Dim #"])),
                "name": clean(r["Dimension"]),
                "codeFormat": clean(r["Code Format"]),
                "sapField": clean(r["Typical SAP Field"]),
                "rule": clean(r["Required Rule"]),
                "example": clean(r["Example"]),
            }
            for r in coa_rows
        ],
        "sourceMap": [
            {
                "dimension": clean(r["Dimension"]),
                "temenos": clean(r["Temenos Source"]),
                "sap": clean(r["SAP Source"]),
                "tsys": clean(r["TSYS Source"]),
                "murex": clean(r["Murex Source"]),
                "consumers": clean(r["Downstream Consumers"]),
                "confidence": clean(r["Confidence"]),
            }
            for r in srcmap_rows
        ],
        "rules": {clean(r["Account Profile"]): [clean(r[c]) for c in rule_cols] for r in rules_rows},
        "ruleLegend": clean(rules_rows[0]["Legend"]) if rules_rows else "",
    }

    material_diffs = sum(1 for r in diffs_rows if clean(r["Severity"]) == "Material")
    counts = {
        "products": len(lines),
        "events": len(events),
        "archetypes": len(arcs_rows),
        "diffs": len(diffs_rows),
        "materialDiffs": material_diffs,
        "transients": len(trn_rows),
        "interProduct": len(xpl_rows),
        "drivers": len(drv_rows),
    }

    # Registry invariants the wireframe's prose and layout rely on.
    for key, expected in EXPECTED.items():
        if key == "stageTotals":
            continue
        require(counts[key] == expected, f"{key} = {counts[key]}, expected {expected}")
    per_stage = [sum(1 for e in events if e["stgId"] == sid) for sid in stage_ids]
    require(
        per_stage == EXPECTED["stageTotals"],
        f"stage totals {per_stage} != {EXPECTED['stageTotals']}",
    )
    require(len(events) == len({e["evtId"] for e in events}), "duplicate EVT_IDs")
    require(len(coa["structure"]) == 9, f"COA structure has {len(coa['structure'])} dimensions, expected 9")
    require(len(coa["sourceMap"]) == 9, f"COA source map has {len(coa['sourceMap'])} rows, expected 9")
    for e in events:
        for side in ("debitCoa", "creditCoa"):
            coa_str = e["posting"][side]
            if not coa_str:
                continue  # non-financial lifecycle events carry no COA coding
            parts = coa_str.split("-")
            require(len(parts) == 9, f"{e['evtId']} {side}: {len(parts)} segments, expected 9")
    line_ids = {p["id"] for p in lines}
    stage_set = set(stage_ids)
    for e in events:
        require(e["prdId"] in line_ids, f"{e['evtId']}: unknown {e['prdId']}")
        require(e["stgId"] in stage_set, f"{e['evtId']}: unknown {e['stgId']}")

    payload = {
        "meta": {
            "source": "apps/volt-console/server/knowledge/gsib/*.csv",
            "registry": "finance_lab.registry (Databricks Unity Catalog)",
            "builder": "databricks/wireframes/build_wireframe_data.py",
        },
        "stages": stages,
        "lines": lines,
        "events": events,
        "keyMatrix": key_matrix,
        "coa": coa,
        "counts": counts,
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"wrote {OUT.relative_to(REPO)}: {len(events)} events, {len(lines)} product lines, {OUT.stat().st_size // 1024} KB")

    # Fill the wireframe template with the fresh document so the served HTML
    # never drifts from the registry. TEMPLATE -> FILLED, same directory.
    here = pathlib.Path(__file__).resolve().parent
    template = here / "lifecycle-metro-map.template.html"
    filled = here / "lifecycle-metro-map.html"
    doc = template.read_text(encoding="utf-8")
    marker = "__DATA__"
    if doc.count(marker) != 1:
        raise SystemExit(f"{template.name}: expected exactly one {marker} placeholder, found {doc.count(marker)}")
    filled.write_text(
        doc.replace(marker, json.dumps(payload, ensure_ascii=False, separators=(",", ":"))),
        encoding="utf-8",
    )
    print(f"wrote {filled.relative_to(REPO)}: filled from {template.name}, {filled.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
