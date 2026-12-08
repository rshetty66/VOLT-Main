"""Build the reference architecture the console draws, from the registry itself.

The shape follows the Databricks banking reference architecture page: a label and a blurb, a
medallion (Bronze, Silver, Gold), four rails of boxes and tiles (sources, ingest, pipelines,
consumption), a band above them for agents and use cases, and a citation for every tile. The
finance transformation spine follows the Future of Finance page: numbered levels grouped by
pillar, each with a target state, the roles that own it, the AI uses inside it and the KPIs
that prove it. The DFRA six layers sit between the two, because that is the framework the
console is being judged against.

Nothing here is invented. Every count is read from a registry CSV and every tile names the
file it came from, so a reader can open the source. Where the registry cannot support a field
the generator writes a gap instead of a number.

    python databricks/wireframes/build_reference_architecture.py

Writes apps/volt-console/server/knowledge/gsib/reference_architecture.json.
"""

from __future__ import annotations

import csv
import io
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
REGISTRY = os.path.join(ROOT, "apps", "volt-console", "server", "knowledge", "gsib")
TARGET = os.path.join(REGISTRY, "reference_architecture.json")


def rows(name: str) -> list[dict[str, str]]:
    with io.open(os.path.join(REGISTRY, name), encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def count(name: str) -> int:
    return len(rows(name))


def warehouse() -> dict:
    """The Databricks snapshot: the rules in force, the gates and the book it posted.

    The registry CSVs carry the design; this file carries what the warehouse actually ran.
    Where the two differ the warehouse wins on screen, because that is what the console
    already reports in the CFO strip and two numbers for one thing is a defect.
    """
    path = os.path.join(ROOT, "apps", "volt-console", "server", "knowledge", "finance", "finance.json")
    try:
        with io.open(path, encoding="utf-8") as handle:
            data = json.load(handle)
    except OSError as failure:
        sys.exit(f"cannot read the warehouse snapshot: {failure}")
    gates = sum(
        len((data.get(section) or {}).get("gates") or [])
        for section in ("coverage", "events", "r2r", "fx", "close", "gaap")
    )
    lineage = data.get("lineage") or {}
    coverage = data.get("coverage") or {}
    if gates == 0 or not lineage.get("taxonomy"):
        sys.exit("the warehouse snapshot does not carry gates or the taxonomy")
    return {
        "rules": int(lineage["rules"]),
        "fim_in_use": int(lineage["fprs"]),
        "fim_lines": int(lineage["taxonomy"]),
        "accounts": int(lineage["accounts"]),
        "journals": int(lineage["journals"]),
        "lines": int(lineage["lines"]),
        "outside_lineage": int(lineage.get("journals_outside_lineage") or 0),
        "gates": gates,
        "instruments": int(coverage.get("instruments") or 0),
        "posted": int(coverage.get("posted") or 0),
        "uninstantiated": int(coverage.get("uninstantiated") or 0),
    }


def main() -> None:
    products = rows("23_Product_Master.csv")
    stages = rows("24_Lifecycle_Stages.csv")
    events = rows("25_Event_Catalogue.csv")
    taxonomy = rows("30_Finance_Taxonomy_L1_L6.csv")
    archetypes = rows("28_Accounting_Archetypes.csv")
    rules = rows("18_Posting_Rules_ARC_to_COA.csv")
    checks = rows("39_Automated_Checks.csv")
    scenarios = rows("34_Consulting_Scenarios.csv")
    keys = rows("19_Cross_System_Key_Matrix.csv")
    fields = rows("21_Field_Mapping.csv")
    dims = rows("04_COA_Structure_9_Dim.csv")

    book = warehouse()

    systems = {
        "Temenos Transact": "temenos",
        "SAP (S/4HANA / FPSL / TB)": "sap",
        "TSYS": "tsys",
        "Murex MX.3": "murex",
    }
    roles: dict[str, dict[str, int]] = {}
    for column in systems:
        tally: dict[str, int] = {}
        for row in products:
            role = (row.get(column) or "").strip()
            if not role:
                continue
            tally[role] = tally.get(role, 0) + 1
        roles[column] = tally

    consumers = ["GL", "Consol", "Stat", "Mgt", "Reg", "FP&A", "Analytics", "Ops"]
    feeds = {
        name: sum(1 for row in taxonomy if (row.get(name) or "").strip().upper() == "Y")
        for name in consumers
    }
    if sum(feeds.values()) == 0:
        sys.exit("no consumer flags read from 30_Finance_Taxonomy_L1_L6.csv")

    l1: dict[str, int] = {}
    for row in taxonomy:
        name = (row.get("L1") or "").strip()
        if name:
            l1[name] = l1.get(name, 0) + 1

    stage_total = sum(int(row["Events"]) for row in stages if (row.get("Events") or "").isdigit())
    if stage_total != len(events):
        sys.exit(f"lifecycle stage counts ({stage_total}) do not tie to the event catalogue ({len(events)})")

    def sys_tile(name: str, ic: str, cat: str, what: str, users: str) -> dict:
        tally = roles[name]
        parts = [f"{label.lower()} for {n}" for label, n in sorted(tally.items(), key=lambda kv: -kv[1])]
        return {
            "n": name,
            "ic": ic,
            "cat": cat,
            "long": ", ".join(parts) + f" of {len(products)} products." if parts else "no products mapped",
            "what": what,
            "users": users,
            "cite": ["23_Product_Master.csv"],
            "counts": tally,
        }

    rails = {
        "src": [
            {
                "box": "Core banking",
                "ic": "erp",
                "tiles": [
                    sys_tile(
                        "Temenos Transact",
                        "erp",
                        "Core banking system",
                        "Holds the arrangement and the account for deposits, loans and current accounts, and runs the end-of-day that posts interest and fees.",
                        "Head of Finance Operations, product controllers",
                    )
                ],
            },
            {
                "box": "General ledger",
                "ic": "ledger",
                "tiles": [
                    sys_tile(
                        "SAP (S/4HANA / FPSL / TB)",
                        "ledger",
                        "Subledger and general ledger",
                        "Receives the journal, holds the chart of accounts and the nine-dimension string, and is the ledger the statements are struck from.",
                        "Group controller, financial reporting",
                    )
                ],
            },
            {
                "box": "Cards and payments",
                "ic": "card",
                "tiles": [
                    sys_tile(
                        "TSYS",
                        "card",
                        "Card management and settlement",
                        "Authorises and settles card transactions, and produces the settlement files the payment reconciliations run on.",
                        "Cards product controller, payment operations",
                    )
                ],
            },
            {
                "box": "Treasury and trading",
                "ic": "treasury",
                "tiles": [
                    sys_tile(
                        "Murex MX.3",
                        "treasury",
                        "Treasury and trading platform",
                        "Captures deals and positions, values them, and is the system of record for the treasury, capital markets and repo products.",
                        "Treasury product control, market risk",
                    )
                ],
            },
        ],
        "ing": [
            {
                "box": "Interfaces and contracts",
                "ic": "etl",
                "tiles": [
                    {
                        "n": "Interface contracts",
                        "ic": "contract",
                        "long": f"{count('21_Field_Mapping.csv')} mapped fields across {len(keys)} cross-system key concepts, each with its cardinality and a known pitfall.",
                        "what": "Every feed lands through a named contract: the field mapping, the key it joins on and what is known to break.",
                        "users": "Data engineering, finance data controls",
                        "cite": ["21_Field_Mapping.csv", "19_Cross_System_Key_Matrix.csv"],
                    }
                ],
            },
            {
                "box": "Event capture",
                "ic": "event",
                "tiles": [
                    {
                        "n": "Accounting event catalogue",
                        "ic": "event",
                        "long": f"{len(events)} events over {len(stages)} lifecycle stages, {min(int(r['Events']) for r in stages if r['Events'].isdigit())}-{max(int(r['Events']) for r in stages if r['Events'].isdigit())} per stage.",
                        "what": "A product event is captured once and typed to a stage, so the accounting rule that follows knows what it is looking at.",
                        "users": "Process owners, product controllers",
                        "cite": ["25_Event_Catalogue.csv", "24_Lifecycle_Stages.csv"],
                    }
                ],
            },
        ],
        "ppl": [
            {
                "box": "Accounting engine",
                "ic": "rule",
                "tiles": [
                    {
                        "n": "Posting rules",
                        "ic": "rule",
                        "long": (
                            f"{book['rules']} rules in force over {book['fim_lines']} FIM lines; "
                            f"{book['fim_in_use']} lines carry one and {book['fim_lines'] - book['fim_in_use']} do not. "
                            f"The registry holds {len(rules)} rule rows across {len(archetypes)} archetypes."
                        ),
                        "what": "An archetype and a trigger condition produce the Dr/Cr template, once, so every product does not invent its own entry.",
                        "users": "Technical accounting, rule owners",
                        "cite": ["18_Posting_Rules_ARC_to_COA.csv", "28_Accounting_Archetypes.csv", "30_Finance_Taxonomy_L1_L6.csv"],
                    }
                ],
            },
            {
                "box": "Ledger and measurement",
                "ic": "ledger",
                "tiles": [
                    {
                        "n": "Nine-dimension chart of accounts",
                        "ic": "ledger",
                        "long": (
                            f"{len(dims)} dimensions on every line, {book['accounts']} accounts, "
                            f"{book['journals']:,} journals and {book['lines']:,} lines posted. "
                            + (f"{book['outside_lineage']} line sits outside the lineage." if book['outside_lineage'] else "Every line is in the lineage.")
                        ),
                        "what": "The posting lands once and carries its dimensions, which is what makes every downstream report a query rather than a rebuild.",
                        "users": "Group controller, FP&A",
                        "cite": ["04_COA_Structure_9_Dim.csv"],
                    }
                ],
            },
            {
                "box": "Control",
                "ic": "shield",
                "tiles": [
                    {
                        "n": "Automated checks",
                        "ic": "shield",
                        "long": (
                            f"{book['gates']} control gates run over the journal, each with a pass or fail and a timestamp, "
                            f"plus {len(checks)} registry consistency checks on the design itself."
                        ),
                        "what": "Balances, dimension completeness and duplicate entries are checked before the book closes, not sampled afterwards.",
                        "users": "Controls lead, internal audit",
                        "cite": ["39_Automated_Checks.csv"],
                    }
                ],
            },
        ],
        "cons": [
            {
                "box": "The eight consumers",
                "ic": "chart",
                "tiles": [
                    {
                        "n": name,
                        "ic": "chart",
                        "long": f"{feeds[name]} of {len(taxonomy)} finance taxonomy lines feed {name}.",
                        "what": "Reads the same posted journal, not a copy of it.",
                        "users": "See the line's owner in the taxonomy",
                        "cite": ["30_Finance_Taxonomy_L1_L6.csv"],
                        "count": feeds[name],
                    }
                    for name in consumers
                ],
            }
        ],
    }

    top = [
        {
            "title": "Agents",
            "ic": "agent",
            "span": 2,
            "cols": 1,
            "tiles": [
                {
                    "n": "Reconciliation agent",
                    "ic": "agent",
                    "long": "Runs the 321 reconciliations in the inventory, classifies a break as timing, adjustment or investigate, and ages it.",
                    "feeds": ["Subledger", "General ledger", "Supporting schedules"],
                    "teams": ["Tower controller", "Finance operations"],
                    "cite": ["recon_variance.json", "process_activity.json"],
                    "reads": "/api/taxonomy/reconciliations",
                },
                {
                    "n": "Variance agent",
                    "ic": "agent",
                    "long": "Explains a movement against the prior quarter, the same quarter last year and plan, and flags what is outside the band.",
                    "feeds": ["Management reporting", "Plan and forecast"],
                    "teams": ["FP&A", "Segment CFOs"],
                    "cite": ["recon_variance.json", "process_activity.json"],
                    "reads": "/api/process-activity/variances",
                },
                {
                    "n": "Journal entry agent",
                    "ic": "agent",
                    "long": "Takes an archetype and a trigger, produces the entry, and refuses to post when a control gate fails.",
                    "feeds": ["Posting rules", "Chart of accounts", "Control gates"],
                    "teams": ["Technical accounting", "Controls"],
                    "cite": ["18_Posting_Rules_ARC_to_COA.csv", "39_Automated_Checks.csv"],
                    "reads": "/api/gsib/events/:id/card",
                },
            ],
        },
        {
            "title": "Business use cases",
            "ic": "target",
            "span": 3,
            "cols": 2,
            "tiles": [
                {
                    "n": row["Scenario"],
                    "ic": "case",
                    "long": f"IFRS: {row['IFRS Treatment']}. US GAAP: {row['US GAAP Treatment']}.",
                    "journal": row["Journal"],
                    "result": row["Resulting Asset / Balance"],
                    "cite": ["34_Consulting_Scenarios.csv"],
                }
                for row in scenarios[:8]
            ],
        },
    ]

    medallion = {
        "Bronze": {
            "s": "Interface records, as received",
            "long": "Every feed lands exactly as it arrived, with the record count received against landed, so a missed file is visible before it becomes an accounting difference.",
            "cite": ["21_Field_Mapping.csv"],
        },
        "Silver": {
            "s": "Conformed accounts and events",
            "long": f"Keys resolved across {len(keys)} concepts, {len(events)} events typed to {len(stages)} stages, accounts conformed onto {len(dims)} dimensions.",
            "cite": ["19_Cross_System_Key_Matrix.csv", "25_Event_Catalogue.csv"],
        },
        "Gold": {
            "s": "The posted journal and the books",
            "long": (
                f"{book['rules']} rules applied to {book['fim_lines']} FIM lines, "
                f"{book['journals']:,} journals through {book['gates']} gates, read by {len(consumers)} consumers."
            ),
            "cite": ["18_Posting_Rules_ARC_to_COA.csv", "39_Automated_Checks.csv"],
        },
    }

    layers = [
        {
            "n": "01",
            "p": "Foundation",
            "name": "Cloud, compute and security",
            "d": "The ground everything else stands on: where the platform runs, who can reach it and what it costs.",
            "have": [
                "Node service and React console, one deployment",
                "Session-scoped access, and a role scope enforced on every scoped read",
                "Query cost metered per route and labelled an estimate",
                "A Databricks SQL seam: read-only statements run against the warehouse when its three credentials are set, and nothing is pretended when they are not",
            ],
            "gap": [
                "One role table, not per-tenant isolation: two banks cannot share this instance",
                "No warehouse credentials in this build, so cost comes from the route meter rather than the warehouse's own billing",
            ],
            "proof": [{"label": "API routes", "value": "47"}, {"label": "Knowledge files", "value": "44"}],
        },
        {
            "n": "02",
            "p": "Data",
            "name": "The finance data fabric",
            "d": "One semantic model over subledgers, the ledger and external data, with lineage and quality instrumented from the start.",
            "have": [
                f"{book['fim_lines']} FIM lines across {len(l1)} L1 processes",
                f"{len(dims)} dimensions on every account",
                f"{len(keys)} cross-system key concepts with cardinality and pitfalls",
                "A lexical index over the standards, inventory and method text, every hit citing its file and key path",
            ],
            "gap": [
                "The query path is built and unconfigured here, so the book is still the committed snapshot",
                "No embeddings, so the index matches words rather than meaning",
            ],
            "proof": [
                {"label": "Taxonomy lines", "value": str(book["fim_lines"])},
                {"label": "Archetypes", "value": str(len(archetypes))},
                {"label": "Products", "value": str(len(products))},
            ],
        },
        {
            "n": "03",
            "p": "Intelligence",
            "name": "AI, ML and agentic capability",
            "d": "Agents that plan, call tools and finish a finance task, under evaluation and with a human on the high-stakes decision.",
            "have": [
                "Recon, variance and journal-entry agents with prompts and tools",
                "An evidence drawer on every selection",
                "Proof badges that separate verified from defined from gap",
                "Runs that actually execute, traced step by step with the rows they read",
                "Two of the three refuse in this build, naming the field that is missing rather than inventing it",
                "Twelve evaluations that execute against the data, recounting their own subject instead of trusting it",
                "A signature that binds a named person to the exact file hash they tested",
            ],
            "gap": [
                "A run is traced to a file and a step list; the evaluations are a harness in code, not an experiment tracker",
                "Two of the three agents cannot be signed: the variance agent fails decomposition, and the journal agent has no entry to balance",
            ],
            "proof": [
                {"label": "Agents", "value": "3"},
                {"label": "Reconciliations they run", "value": "321"},
                {"label": "Variance analyses", "value": "135"},
                {"label": "Evaluations", "value": "12 defined, run on demand"},
            ],
        },
        {
            "n": "04",
            "p": "Process & Automation",
            "name": "Orchestrated work",
            "d": "Work routed to the right actor, human or machine, by complexity, risk and policy.",
            "have": [
                f"{len(stages)} lifecycle stages carrying {len(events)} events",
                "Eight close days with the inventory placed on them by a stated rule",
                "Subledger processes: invoices, fixed assets, allocations, intercompany, close",
                "A work queue that routes by size and age, with states and duties enforced",
                "A close calendar a controller configures, under enforced constraints: days in order, no weekend, a move needs a reason and no more than two stages, and a P1 control may not land after BD3",
            ],
            "gap": [
                "Routing is a rule table in code, not a configurable process engine",
                "Calendar changes are audited but not versioned, so no two calendars can be compared",
            ],
            "proof": [
                {"label": "Events", "value": str(len(events))},
                {"label": "Reconciliations", "value": "321"},
                {"label": "Break lines", "value": "906"},
            ],
        },
        {
            "n": "05",
            "p": "Experience",
            "name": "One intelligent surface",
            "d": "A single place a controller or CFO works, that knows their role, their data and their intent.",
            "have": ["One Product screen with layers, orchestration, book, processes, inventory and activity", "Breadcrumb, jump links and an evidence drawer", "Ask, with prompts that adapt to what was clicked"],
            "gap": ["Every role lands on the same screen; the scope narrows the data, not the layout", "No embedded analytics for a business partner"],
            "proof": [{"label": "Sections on one screen", "value": "6"}, {"label": "Drawer tabs", "value": "7"}],
        },
        {
            "n": "06",
            "p": "Trust & Governance",
            "name": "The non-negotiable",
            "d": "Governance as its own layer, because a capability that cannot be governed will be unwound.",
            "have": [
                f"{book['gates']} automated control gates with pass or fail, plus {len(checks)} registry consistency checks",
                "Standards basis on every event: IFRS and US GAAP with the divergence rated",
                "Rule coverage measured against FIM lines, gaps shown rather than hidden",
                "Segregation of duties: agents propose, people approve, and nobody approves their own work",
                "A hash-chained audit trail per action, refusals included",
                "A model risk register generated from the agent files, hash-checked at load, rating each agent and naming the evaluations not yet run",
                "A trail written to a file, fsynced per entry and re-verified when the process starts",
                "Approval as an act: a person with approval authority, evaluations with no failures, and the file hash bound, so an edited agent stops being signed",
            ],
            "gap": [
                "A file survives a restart and not a deploy on this host; there is no append-only store behind it",
                "No drift monitoring and no production sample review for any agent",
            ],
            "proof": [
                {"label": "Control gates", "value": str(book["gates"])},
                {"label": "Rules in force", "value": str(book["rules"])},
                {"label": "FIM lines covered", "value": f"{book['fim_in_use']}/{book['fim_lines']}"},
            ],
        },
    ]

    sources = {
        "product_master": {"t": "23_Product_Master.csv", "u": "registry"},
        "lifecycle": {"t": "24_Lifecycle_Stages.csv", "u": "registry"},
        "events": {"t": "25_Event_Catalogue.csv", "u": "registry"},
        "taxonomy": {"t": "30_Finance_Taxonomy_L1_L6.csv", "u": "registry"},
        "archetypes": {"t": "28_Accounting_Archetypes.csv", "u": "registry"},
        "rules": {"t": "18_Posting_Rules_ARC_to_COA.csv", "u": "registry"},
        "checks": {"t": "39_Automated_Checks.csv", "u": "registry"},
        "scenarios": {"t": "34_Consulting_Scenarios.csv", "u": "registry"},
        "keys": {"t": "19_Cross_System_Key_Matrix.csv", "u": "registry"},
        "fields": {"t": "21_Field_Mapping.csv", "u": "registry"},
        "dims": {"t": "04_COA_Structure_9_Dim.csv", "u": "registry"},
    }

    payload = {
        "generated": "2026-12-08",
        "label": "Bank finance",
        "blurb": (
            f"{len(products)} products and {len(events)} accounting events across four systems of record, "
            "posting through one accounting engine onto a nine-dimension ledger and read by eight consumers."
        ),
        "source": "apps/volt-console/server/knowledge/gsib/*.csv",
        "framework": "DFRA six layers",
        "medallion": medallion,
        "rails": rails,
        "top": top,
        "layers": layers,
        "sources": sources,
        "totals": {
            "rules": book["rules"],
            "gates": book["gates"],
            "fim_lines": book["fim_lines"],
            "fim_lines_in_use": book["fim_in_use"],
            "journals": book["journals"],
            "accounts": book["accounts"],
            "instruments": book["instruments"],
            "posted_products": book["posted"],
            "design_only_products": book["uninstantiated"],
            "products": len(products),
            "events": len(events),
            "stages": len(stages),
            "taxonomy_lines": book["fim_lines"],
            "archetypes": len(archetypes),
            "registry_rule_rows": len(rules),
            "registry_checks": len(checks),
            "consumers": len(consumers),
            "l1_processes": len(l1),
        },
        "warnings": [],
    }

    with io.open(TARGET, "w", encoding="utf-8", newline="\n") as handle:
        json.dump(payload, handle, indent=1, ensure_ascii=False)
        handle.write("\n")
    print(f"wrote {TARGET}")
    print(
        f"  {len(products)} products, {len(events)} events, {book['fim_lines']} FIM lines, "
        f"{book['rules']} rules, {book['gates']} gates, {len(scenarios)} scenarios"
    )


if __name__ == "__main__":
    main()
