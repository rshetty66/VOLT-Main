"""Read the reconciliation and variance taxonomy workbook into the console's JSON.

The workbook is the source of truth: `docs/business/GSIB_Master RECVARIANCE_INVENTORY_Taxonomy.xlsx`,
a D-SIB inventory of 321 reconciliations, 135 variance analyses, 44 attestations and 116
processes, each row a candidate agent configuration.

This reads it with the standard library only (an .xlsx is a zip of XML), so the build
works where openpyxl is not installed, and writes one JSON the console can filter:

    python databricks/wireframes/build_taxonomy_snapshot.py

Writes: apps/volt-console/server/knowledge/taxonomy/recon_variance.json

Nothing is invented: every field is a column of the sheet it came from. Where a sheet
carries a count the workbook itself computed, that count is kept and cross-checked
against the rows, and a mismatch is reported in `warnings` rather than hidden.
"""
import datetime as dt
import json
import pathlib
import re
import zipfile
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parents[2]
SOURCE = ROOT / "docs" / "business" / "GSIB_Master RECVARIANCE_INVENTORY_Taxonomy.xlsx"
OUT = ROOT / "apps" / "volt-console" / "server" / "knowledge" / "taxonomy" / "recon_variance.json"

NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
      "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships"}
REL_NS = "{http://schemas.openxmlformats.org/package/2006/relationships}"

SHEETS = ["Process_Map", "Recon_Inventory", "Variance_Inventory", "Attestations", "Summary", "Codes", "Sources"]


def shared_strings(book):
    if "xl/sharedStrings.xml" not in book.namelist():
        return []
    root = ET.fromstring(book.read("xl/sharedStrings.xml"))
    out = []
    for si in root.findall("m:si", NS):
        out.append("".join(node.text or "" for node in si.iter(f"{{{NS['m']}}}t")))
    return out


def sheet_paths(book):
    workbook = ET.fromstring(book.read("xl/workbook.xml"))
    rels = ET.fromstring(book.read("xl/_rels/workbook.xml.rels"))
    targets = {rel.get("Id"): rel.get("Target") for rel in rels.findall(f"{REL_NS}Relationship")}
    paths = {}
    for sheet in workbook.find("m:sheets", NS).findall("m:sheet", NS):
        rid = sheet.get(f"{{{NS['r']}}}id")
        target = targets.get(rid, "")
        paths[sheet.get("name")] = "xl/" + target.lstrip("/").replace("xl/", "")
    return paths


def column_index(ref):
    letters = re.match(r"([A-Z]+)", ref or "A").group(1)
    n = 0
    for ch in letters:
        n = n * 26 + (ord(ch) - 64)
    return n - 1


def read_sheet(book, path, strings):
    root = ET.fromstring(book.read(path))
    rows = []
    for row in root.iter(f"{{{NS['m']}}}row"):
        cells = {}
        for cell in row.findall("m:c", NS):
            kind = cell.get("t")
            value_node = cell.find("m:v", NS)
            inline = cell.find("m:is", NS)
            if kind == "inlineStr" and inline is not None:
                value = "".join(n.text or "" for n in inline.iter(f"{{{NS['m']}}}t"))
            elif value_node is None:
                value = ""
            elif kind == "s":
                index = int(value_node.text or "0")
                value = strings[index] if index < len(strings) else ""
            else:
                value = value_node.text or ""
            cells[column_index(cell.get("r"))] = value.strip() if isinstance(value, str) else value
        if cells:
            width = max(cells) + 1
            rows.append([cells.get(i, "") for i in range(width)])
    return rows


def as_number(value):
    try:
        return float(str(value).replace(",", "").strip())
    except (TypeError, ValueError):
        return 0


def to_records(rows):
    """The header is the first row with three or more filled cells; everything after it is data."""
    header_index = None
    for i, row in enumerate(rows[:8]):
        if sum(1 for cell in row if str(cell).strip()) >= 3:
            header_index = i
            break
    if header_index is None:
        return [], []
    header = [str(cell).strip() for cell in rows[header_index]]
    while header and not header[-1]:
        header.pop()
    records = []
    for row in rows[header_index + 1:]:
        if not any(str(cell).strip() for cell in row):
            continue
        record = {}
        for i, name in enumerate(header):
            if not name:
                continue
            record[name] = row[i] if i < len(row) else ""
        records.append(record)
    return header, records


def slug(name):
    # "# Reconciliations" is a count, not a comment: drop the hash so the key reads reconciliations.
    cleaned = re.sub(r"[^a-z0-9]+", "_", str(name).lstrip("#").lower())
    return cleaned.strip("_")


def clean(record, numbers=()):
    out = {}
    for key, value in record.items():
        key_slug = slug(key)
        out[key_slug] = as_number(value) if key_slug in numbers else ("" if value is None else str(value).strip())
    return out


def main():
    if not SOURCE.exists():
        raise SystemExit(f"missing {SOURCE}")
    with zipfile.ZipFile(SOURCE) as book:
        strings = shared_strings(book)
        paths = sheet_paths(book)
        data = {}
        for name in SHEETS:
            data[name] = to_records(read_sheet(book, paths[name], strings))

    _, processes = data["Process_Map"]
    _, recons = data["Recon_Inventory"]
    _, variances = data["Variance_Inventory"]
    _, attestations = data["Attestations"]
    _, summary = data["Summary"]
    _, codes = data["Codes"]
    _, sources = data["Sources"]

    warnings = []

    def group(rows, key):
        counts = {}
        for row in rows:
            value = str(row.get(key, "")).strip()
            if value:
                counts[value] = counts.get(value, 0) + 1
        return counts

    towers = group(recons, "Tower code")
    categories = group(recons, "Category")
    patterns = group(recons, "Agent pattern")
    var_types = group(variances, "Variance type")

    # The workbook counts its own rows in Process_Map; check them against the inventories.
    recon_by_process = group(recons, "L2 process")
    var_by_process = group(variances, "L2 process")
    for row in processes:
        name = str(row.get("L2 process", "")).strip()
        if not name:
            continue
        declared = as_number(row.get("# Reconciliations", 0))
        actual = recon_by_process.get(name, 0)
        if declared and int(declared) != actual:
            warnings.append(f"{name}: sheet says {int(declared)} reconciliations, inventory has {actual}")

    payload = {
        "generated": dt.datetime.now().strftime("%Y-%m-%d %H:%M"),
        "as_of": "2026-12-08",
        "source": SOURCE.name,
        "note": (
            "Each row is a candidate agent configuration: what to compare, how, how often, who owns it, "
            "which attestation it supports and by what basis. Read from the workbook; nothing added."
        ),
        "counts": {
            "reconciliations": len(recons),
            "variances": len(variances),
            "attestations": len(attestations),
            "processes": len(processes),
            "sources": len(sources),
            "categories": len(categories),
            "variance_types": len(var_types),
            "towers": len(towers),
        },
        "categories": categories,
        "varianceTypes": var_types,
        "patterns": patterns,
        "processes": [clean(row, numbers={"reconciliations", "variance_analyses"}) for row in processes],
        "reconciliations": [clean(row) for row in recons],
        "variances": [clean(row) for row in variances],
        "attestations": [clean(row, numbers={"recons_citing", "variances_citing"}) for row in attestations],
        "codes": [clean(row) for row in codes],
        "sources": [clean(row) for row in sources],
        "summary": [clean(row, numbers={"total", "p1", "p2", "p3"}) for row in summary],
        "warnings": warnings,
    }
    # towers is a derived convenience list; keep it honest and simple
    payload["towers"] = [
        {
            "code": code,
            "reconciliations": towers.get(code, 0),
            "variances": sum(1 for v in variances if str(v.get("Tower code", "")).strip() == code),
            "processes": sum(1 for p in processes if str(p.get("Tower code", "")).strip() == code),
        }
        for code in sorted(towers)
    ]

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(
        f"wrote {OUT}\n"
        f"  reconciliations {payload['counts']['reconciliations']} in {len(categories)} categories\n"
        f"  variances {payload['counts']['variances']} in {len(var_types)} types\n"
        f"  attestations {payload['counts']['attestations']} · processes {payload['counts']['processes']} · sources {payload['counts']['sources']}\n"
        f"  warnings {len(warnings)}"
    )
    for warning in warnings[:5]:
        print("   -", warning)


if __name__ == "__main__":
    main()
