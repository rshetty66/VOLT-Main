import csv, json, pathlib, datetime, re, sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import build_facts

REPO = pathlib.Path(r"C:\Users\shett\.vibe\worktrees\VOLT-Main-653a5726c3cf\databricks-registry")
GSIB = REPO / "apps" / "volt-console" / "server" / "knowledge" / "gsib"
TPL = REPO / "databricks" / "wireframes" / "prototype" / "app.template.html"
OUT = REPO / "databricks" / "wireframes" / "prototype" / "prototype.html"


def rows(name):
    with open(GSIB / name, encoding="utf-8-sig", newline="") as fh:
        return [{k.strip(): (v or "").strip() for k, v in r.items() if k} for r in csv.DictReader(fh)]


def col(row, *names):
    for n in names:
        if n in row:
            return row[n]
        for k in row:
            if k.lower() == n.lower():
                return row[k]
    for n in names:
        for k in row:
            if k.lower().startswith(n.lower()):
                return row[k]
    return ""


truthy = lambda v: bool(v) and str(v).strip().lower() not in ("n", "no", "false", "-", "0", "")

ev_rows = rows("25_Event_Catalogue.csv")
events = []
for r in ev_rows:
    events.append({
        "id": col(r, "EVT_ID"), "prd": col(r, "PRD_ID"), "stg": col(r, "STG_ID"),
        "arc": col(r, "ARC_ID"), "fpr": col(r, "FPR_ID"),
        "txn": col(r, "Transaction Event"), "ae": col(r, "Accounting Event"),
        "klass": col(r, "Class"), "ifrs": col(r, "IFRS Entry"), "us": col(r, "US GAAP Entry"),
        "ifr": col(r, "IFRS Ref"), "usr": col(r, "US GAAP Ref"),
        "diff": col(r, "IFRS vs GAAP"), "note": col(r, "Difference Note"),
        "tax": [col(r, f"L{i}") for i in range(1, 7)],
        "dr": col(r, "Debit Account"), "drn": col(r, "Debit Account Name"),
        "cr": col(r, "Credit Account"), "crn": col(r, "Credit Account Name"),
        "drcoa": col(r, "Sample Dr COA"), "crcoa": col(r, "Sample Cr COA"),
        "reg": col(r, "Reg Reports"),
        "cons": {k: truthy(col(r, label)) for k, label in [
            ("gl", "GL"), ("consol", "Consol"), ("stat", "Stat"), ("mgt", "Mgt"),
            ("reg", "Reg"), ("fpa", "FP&A"), ("analytics", "Analytics"), ("ops", "Ops")]},
        "sys": {"tem": col(r, "Temenos"), "sap": col(r, "SAP"), "tsys": col(r, "TSYS"), "murex": col(r, "Murex")},
    })

products = [{"id": col(r, "PRD_ID"), "name": col(r, "Product Group"),
             "lob": col(r, "Line of Business"), "events": int(col(r, "Events") or 0)}
            for r in rows("23_Product_Master.csv")]
stages = [{"id": col(r, "STG_ID"), "name": col(r, "Stage")} for r in rows("24_Lifecycle_Stages.csv")]
arcs = [{"id": col(r, "ARC_ID"), "ae": col(r, "Accounting Event"), "klass": col(r, "Class"),
         "diff": col(r, "Difference"), "tax": [col(r, f"L{i}") for i in range(1, 7)],
         "ctrl": col(r, "Ops Control")} for r in rows("28_Accounting_Archetypes.csv")]
rules = [{"arc": col(r, "ARC_ID"), "dr": col(r, "Debit Account"), "drn": col(r, "Debit Account Name"),
          "cr": col(r, "Credit Account"), "crn": col(r, "Credit Account Name"),
          "ifr": col(r, "IFRS Treatment"), "usr": col(r, "US GAAP Treatment"),
          "note": col(r, "Posting Note")} for r in rows("18_Posting_Rules_ARC_to_COA.csv")]
diffs = [{"arc": col(r, "ARC_ID"), "diff": col(r, "Difference"), "sev": col(r, "Severity")}
         for r in rows("29_IFRS_vs_US_GAAP_Diffs.csv")]
fim = [{"id": col(r, "FPR_ID"), "l1": col(r, "L1"), "l2": col(r, "L2"), "l3": col(r, "L3"),
        "l4": col(r, "L4"), "l5": col(r, "L5"), "l6": col(r, "L6"),
        "treat": col(r, "Accounting Entry"), "ref": col(r, "IFRS"),
        "ctrl": col(r, "Key Control"),
        **{k: truthy(col(r, lab)) for k, lab in [("gl", "GL"), ("consol", "Consol"), ("stat", "Stat"),
                                                  ("mgt", "Mgt"), ("reg", "Reg"), ("fpa", "FP&A"),
                                                  ("analytics", "Analytics"), ("ops", "Ops")]}}
       for r in rows("30_Finance_Taxonomy_L1_L6.csv")]

drivers = len(rows("33_FP_A_Drivers.csv"))
transients = len(rows("31_Transient_Movements.csv"))

# registry run snapshot, if published
run = {"runId": "registry", "checks": 0}
snap = REPO / "databricks" / "wireframes" / "pipeline-run.json"
if snap.exists():
    p = json.loads(snap.read_text(encoding="utf-8"))
    run = {"runId": str(p.get("runId", "registry"))[:22], "checks": int(p.get("passed", 0))}

counts = {
    "events": len(events), "products": len(products), "stages": len(stages),
    "archetypes": len(arcs), "rules": len(rules), "diffs": len(diffs),
    "material": sum(1 for d in diffs if d["sev"].strip().lower() == "material"),
    "fim": len(fim), "domains": len({f["l1"] for f in fim if f["l1"]}),
    "drivers": drivers, "transients": transients,
}

facts = build_facts.build(events, rules, arcs)
facts["runId"] = run["runId"]
facts["catalog"] = "workspace.registry"
facts["checks"] = run["checks"]

data = {"meta": {"runId": run["runId"], "checks": run["checks"],
                 "built": datetime.date.today().isoformat()},
        "counts": counts, "stages": stages, "products": products, "events": events,
        "arcs": arcs, "rules": rules, "diffs": diffs, "fim": fim, "facts": facts}

tpl = TPL.read_text(encoding="utf-8")
html = tpl.replace("/*__DATA__*/{}", json.dumps(data, separators=(",", ":")))
assert "__DATA__" not in html
OUT.write_text(html, encoding="utf-8")
print("wrote", OUT, f"{OUT.stat().st_size/1024:.0f} KB")
print("counts:", counts)
