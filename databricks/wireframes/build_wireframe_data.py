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
import re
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


def first_token(header: str) -> str:
    m = re.match(r"[A-Za-z0-9]+", header or "")
    return m.group(0).lower() if m else ""


# The registry's own role vocabulary -> end-state architecture layer. The
# per-system role text in the event catalogue ("Primary system of record: ...",
# "Subledger / GL: ...", "Interface: ...") decides where each system sits; the
# four layers mirror the reference end-state architecture (source systems ->
# data provisioning & subledger -> processing & analytics -> report & consume).
ROLE_LAYER = (
    ("primary system of record", "L1", "source of record"),
    ("interface", "L1", "source interface"),
    ("subledger", "L2", "sub-ledger / general ledger"),
)


def role_kind(text: str) -> tuple[str, str] | None:
    t = clean(text).lower()
    if not t or t == "n/a":
        return None
    for prefix, layer, kind in ROLE_LAYER:
        if t.startswith(prefix):
            return (layer, kind)
    return ("L1", "source interface")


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

    # System registry, derived from the Field Mapping workbook: the system
    # columns sit between "Data Type" and the confidence block, so a workbook
    # that adds, renames or drops a system flows through without code changes.
    with open(GSIB / "21_Field_Mapping.csv", encoding="utf-8-sig", newline="") as fh:
        fm_fields = next(csv.reader(fh))
    fm_start = fm_fields.index("Data Type") + 1
    fm_end = next(i for i, h in enumerate(fm_fields) if h.startswith("Conf."))
    fm_by_id = {first_token(h): h for h in fm_fields[fm_start:fm_end]}
    require(len(fm_by_id) >= 1, "Field Mapping workbook exposes no system columns")
    ev_fields = list(events_rows[0].keys())
    ev_col = {}
    for sid in fm_by_id:
        hits = [h for h in ev_fields if first_token(h) == sid]
        require(len(hits) == 1, f"event catalogue: expected exactly one {sid} system column, found {hits}")
        ev_col[sid] = hits[0]
    key_cols = {first_token(h): h for h in keys_rows[0].keys() if h.endswith(" Key") and h != "Master Join Key"}
    src_cols = {first_token(h): h for h in srcmap_rows[0].keys() if h.endswith(" Source")}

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
                    **{sid: clean(r[ev_col[sid]]) for sid in fm_by_id},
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

    # Per-system architecture placement: the modal role the registry assigns
    # each system across the catalogue decides its end-state layer.
    systems = []
    for sid, fm_name in fm_by_id.items():
        tally: dict[tuple[str, str], int] = {}
        for r in events_rows:
            rk = role_kind(clean(r[ev_col[sid]]))
            if rk:
                tally[rk] = tally.get(rk, 0) + 1
        require(tally, f"system {sid}: no engaged rows in the event catalogue")
        layer, kind = max(tally.items(), key=lambda kv: kv[1])[0]
        systems.append(
            {
                "id": sid,
                "name": fm_name,
                "short": re.split(r"[\s(]", fm_name)[0],
                "layer": layer,
                "kind": kind,
            }
        )
    architecture = {
        "layers": [
            {"id": "L1", "name": "Source Systems", "desc": "Systems of record and source interfaces that originate lifecycle events"},
            {"id": "L2", "name": "Sub-ledger & Universal Journal", "desc": "Finance sub-ledgers, valuation and the universal journal where the COA string is assigned"},
            {"id": "L3", "name": "Processing & Analytics", "desc": "Engines and analytics consuming posted results"},
            {"id": "L4", "name": "Report & Consume", "desc": "Regulatory returns, management reporting and disclosure"},
        ]
    }

    key_matrix = [
        {
            "keyId": clean(r["KEY_ID"]),
            "concept": clean(r["Key Concept"]),
            "keys": {sid: clean(r[key_cols[sid]]) for sid in fm_by_id if sid in key_cols},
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
                "sources": {sid: clean(r[src_cols[sid]]) for sid in fm_by_id if sid in src_cols},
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
        "systems": systems,
        "architecture": architecture,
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
