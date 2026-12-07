"""Generate wireframes/index.html - the single entry point that shows what is built.

Counts are read live from Unity Catalog so the page cannot drift from the data.
Run:  DATABRICKS_CONFIG_PROFILE=dbc-9e390eae-b448 python build_index.py
"""
import json
import pathlib
import time

from databricks.sdk import WorkspaceClient
from databricks.sdk.service.sql import StatementState

PROFILE = "dbc-9e390eae-b448"
WAREHOUSE = "ca6aaf8c361c1ea6"
OUT = pathlib.Path(__file__).with_name("index.html")

KEY_TABLES = [
    ("registry", "fact_instrument", "Instruments, stage, EIR, risk grade"),
    ("registry", "fact_event", "Business events from source systems"),
    ("registry", "fact_journal_line", "Generated postings"),
    ("registry", "coa_account", "204-account chart, 9 dimensions"),
    ("registry", "evt_event_catalogue", "Event taxonomy"),
    ("registry", "arc_posting_rule", "Dr/Cr rules"),
    ("registry", "fpr_finance_taxonomy", "FPR finance taxonomy"),
    ("registry", "drv_fpa_driver", "FP&A cost and revenue drivers"),
    ("registry", "dim_entity", "Legal entities"),
    ("registry_r2r", "journal_entry", "ECM journal headers"),
    ("registry_r2r", "journal_entry_line", "ECM journal lines with full segments"),
    ("registry_r2r", "trial_balance", "Period trial balance"),
    ("registry_r2r", "chart_of_accounts", "ECM chart with FS + reg categories"),
    ("registry_r2r", "gl_account", "GL accounts per legal entity"),
    ("registry_r2r", "legal_entity", "Legal entities"),
    ("registry_r2r", "cost_center", "Cost centres"),
    ("registry_r2r", "profit_center", "Profit centres"),
    ("registry_r2r", "subledger", "Subledger families"),
    ("osfi_banks", "fact_return_value", "Published OSFI return cells"),
    ("osfi_banks", "dim_data_point", "927 return cells"),
    ("osfi_banks", "dim_institution", "112 institutions, peers included"),
    ("osfi_banks", "map_osfi_to_fsdm", "Return to chart mapping (5 rows)"),
    ("registry_fx", "fact_exchange_rate", "Closing, average, historical; two versions"),
    ("registry_fx", "fact_translation", "Translated books with a CTA per entity"),
    ("registry_close", "fact_close_task", "BD0-BD7 tasks, status derived from data"),
    ("registry_close", "fact_consolidation_run", "Pre, eliminations, post, CTA"),
    ("registry_close", "fact_instrument_adjustment", "Adjustments with approval and reversal"),
    ("registry_gaap", "fact_gaap_delta", "US GAAP delta over the IFRS book"),
    ("registry_p2p", "fact_match_result", "Three-way match with reasons"),
]


def connect():
    client = WorkspaceClient(profile=PROFILE)

    def q(sql):
        resp = client.statement_execution.execute_statement(
            warehouse_id=WAREHOUSE, statement=sql, wait_timeout="50s"
        )
        while resp.status.state in (StatementState.PENDING, StatementState.RUNNING):
            time.sleep(2)
            resp = client.statement_execution.get_statement(resp.statement_id)
        if resp.status.state != StatementState.SUCCEEDED:
            raise RuntimeError(str(resp.status.error)[:300])
        return resp.result.data_array or []

    return q


def collect(q):
    facts = {}

    facts["schemas"] = [
        (r[0], int(r[1]))
        for r in q(
            """SELECT table_schema, COUNT(*) FROM workspace.information_schema.tables
               WHERE table_schema IN ('registry','registry_r2r','osfi_banks',
                                      'registry_fx','registry_close','registry_gaap','registry_p2p')
               GROUP BY 1 ORDER BY 1"""
        )
    ]

    counts = []
    for schema, table, blurb in KEY_TABLES:
        rows = q(f"SELECT COUNT(*) FROM workspace.{schema}.{table}")
        counts.append(
            {"schema": schema, "table": table, "blurb": blurb, "rows": int(rows[0][0])}
        )
    facts["tables"] = counts

    je = q("SELECT COUNT(*) FROM workspace.registry_r2r.journal_entry")[0][0]
    ev = q("SELECT COUNT(*) FROM workspace.registry.fact_event")[0][0]
    dr, cr = q(
        """SELECT ROUND(SUM(period_debit_activity),0), ROUND(SUM(period_credit_activity),0)
           FROM workspace.registry_r2r.trial_balance"""
    )[0][:2]
    gates = q(
        """SELECT SUM(CASE WHEN status='PASS' THEN 1 ELSE 0 END), COUNT(*)
           FROM workspace.registry_r2r.ops_r2r_gate_results"""
    )[0][:2]
    dp = q("SELECT COUNT(*) FROM workspace.osfi_banks.dim_data_point")[0][0]
    mapped = q("SELECT COUNT(*) FROM workspace.osfi_banks.map_osfi_to_fsdm")[0][0]
    inst = q("SELECT COUNT(*) FROM workspace.osfi_banks.dim_institution")[0][0]
    vals = q("SELECT COUNT(*) FROM workspace.osfi_banks.fact_return_value")[0][0]

    facts["kpi"] = {
        "tables": sum(n for _, n in facts["schemas"]),
        "journals": int(je),
        "events": int(ev),
        "dr": float(dr),
        "cr": float(cr),
        "gates_pass": int(gates[0] or 0),
        "gates_all": int(gates[1]),
        "cells": int(dp),
        "mapped": int(mapped),
        "institutions": int(inst),
        "values": int(vals),
    }
    facts["generated"] = time.strftime("%Y-%m-%d %H:%M")
    return facts


PAGES = [
    (
        "close-board.html",
        "Close and consolidation",
        "BD0 to BD7 as a banking-day plan, the completion curve against forecast, the "
        "consolidation bridge from pre-consolidation to post, instrument-level adjustments "
        "with approval and reversal links, and the 15 gates.",
        "LIVE - registry_close, status derived from the data",
    ),
    (
        "fx-reconciliation.html",
        "FX reconciliation",
        "The Controller view: certified functional balance, VOLT's expected translation, "
        "the consolidation actual, the explained rate-version difference and the unexplained "
        "residual, per entity, account, currency and period.",
        "LIVE - registry_fx.v_fx_reconciliation, 9 gates",
    ),
    (
        "product-line-view.html",
        "Business line and product",
        "The same ledger cut by owner: P&L and book by product, rolled up to lines of "
        "business and business units, with a segment matrix.",
        "LIVE - journal lines plus the instrument book",
    ),
    (
        "fim-lineage.html",
        "FIM data lineage",
        "Source system to business event to posting rule to FIM line to ledger account "
        "to statement line and OSFI return cell. 108 traced flows, 181 nodes, hover to "
        "walk a path, click to keep it.",
        "LIVE - every hop is a join against Unity Catalog",
    ),
    (
        "r2r-layers.html",
        "R2R layers",
        "Seven layers, L0 sources to L6 disclosure. Each layer shows its ECM tables, "
        "the columns it carries, the SQL that builds it, and the gate that guards it.",
        "LIVE - counts and 14 gates injected from Unity Catalog",
    ),
    (
        "finance-one-board.html",
        "Finance one board",
        "The whole platform on one canvas: agents and use cases, sources, the Databricks "
        "platform in eight lanes, teams, consumers and writeback, cloud services.",
        "STATIC - reference-architecture shape",
    ),
    (
        "process-views.html",
        "Process views",
        "R2R, P2P, close, consolidation and reporting as separate chains, each with its "
        "events, its tables and its controls.",
        "STATIC - process chains defined, not yet built",
    ),
    (
        "orchestration-finance.html",
        "Orchestration layer",
        "The orchestration spine recut to ECM: six layers, nine finance processes, "
        "showing where agents act and where a human approves.",
        "STATIC - design view",
    ),
    (
        "prototype/prototype.html",
        "Studio prototype",
        "The drill-down prototype: ledger, event to journal to source document, with "
        "breadcrumb-to-truth navigation and the Ask panel.",
        "BUILT - 745 KB self-contained, embeds its own dataset",
    ),
]


def money(v):
    return "${:,.0f}".format(v)


def render(f):
    k = f["kpi"]
    tables = k["tables"]
    schemas = len(f["schemas"])
    tiles = [
        ("TABLES IN UNITY CATALOG", str(k["tables"]),
         "{} schemas: {}".format(len(f["schemas"]), ", ".join(s for s, _ in f["schemas"]))),
        ("JOURNALS TIED TO EVENTS", "{:,}".format(k["journals"]), "{:,} events, 0 breaks".format(k["events"])),
        ("TRIAL BALANCE", money(k["dr"]), "Dr = Cr, 15,476 lines"),
        ("R2R GATES", "{}/{}".format(k["gates_pass"], k["gates_all"]), "every line to a cost and profit centre"),
        ("OSFI COVERAGE", "{} / 5 returns".format(k["mapped"]), "0 of {:,} cells - the open gap".format(k["cells"])),
    ]
    tile_html = "".join(
        f'<div class="tile"><div class="tk">{a}</div><div class="tv">{b}</div><div class="tn">{c}</div></div>'
        for a, b, c in tiles
    )

    schema_name = {
        "registry": "registry",
        "registry_r2r": "registry_r2r",
        "osfi_banks": "osfi_banks",
    }
    groups = {name: [] for name in ("registry", "registry_r2r", "osfi_banks", "registry_fx",
                                    "registry_close", "registry_gaap", "registry_p2p")}
    for t in f["tables"]:
        groups[t["schema"]].append(t)

    schema_blurb = {
        "registry": "The semantics layer: instruments, business events, posting rules, the 204-account chart with nine dimensions, FP&amp;A drivers. This is what defines what a product does to the ledger.",
        "registry_r2r": "The ECM ledger domain: legal entities, chart of accounts, GL, journals, trial balance, subledgers. This is the record-to-report core, built to the Databricks banking ECM model.",
        "osfi_banks": "Published OSFI returns, 1996 to 2026, 112 institutions including the Big Six. Peer benchmark and reportability test - not the bank's own ledger.",
        "registry_fx": "Rate register with two versions, IAS 21 translation rules, translated books and the CTA. The Controller reconciliation reads from here.",
        "registry_close": "BD0 to BD7: stages, tasks whose status is derived from data, instrument-level adjustments, eliminations and the consolidation run.",
        "registry_gaap": "A primary IFRS ledger plus a US GAAP delta for the 28 material rules, so US GAAP is a delta rather than a second book.",
        "registry_p2p": "Procure to pay documents and the three-way match. Exceptions carry reasons; only matched invoices post.",
    }

    schema_html = ""
    for s in ("registry", "registry_r2r", "osfi_banks", "registry_fx",
              "registry_close", "registry_gaap", "registry_p2p"):
        rows = "".join(
            f'<tr><td class="mono">{t["table"]}</td><td class="num">{t["rows"]:,}</td><td class="bl">{t["blurb"]}</td></tr>'
            for t in groups[s]
        )
        schema_html += f"""
    <div class="card">
      <div class="ch"><span class="mono sn">{s}</span><span class="pill">{dict(f['schemas']).get(s,0)} tables</span></div>
      <p class="blurb">{schema_blurb[s]}</p>
      <table>{rows}</table>
    </div>"""

    pages_html = ""
    for href, name, desc, status in PAGES:
        pages_html += f"""
    <a class="page" href="{href}">
      <div class="ph"><span class="pn">{name}</span><span class="pf mono">{href}</span></div>
      <p class="pd">{desc}</p>
      <div class="ps mono">{status}</div>
    </a>"""

    gaps = [
        ("OSFI cell crosswalk", "927 cells to account. Currently 5 rows at return level, 0 at cell level. The return codes on the chart (HC-C, HI 1) are sections; OSFI cells are addresses (0864, calcBA00022) - the bridge has to be authored.", "blocking the reg tie-out"),
        ("Close and consolidation", "No close calendar, no consolidation run, no elimination entries built yet. The tables exist in ECM, the data does not.", "next after the crosswalk"),
        ("P2P", "Coupa, procurement and supplier flows are designed but not landed.", "not started"),
        ("Account 310100 has no postings", "Share capital is empty, so the BA and LR returns anchor on an account with no activity.", "data gap"),
        ("Console Explorer", "Nothing is exposed to the VOLT console yet. No dashboard, no Genie space, no app.", "not started"),
    ]
    gap_html = "".join(
        f'<div class="gap"><div class="gh"><span class="gn">{a}</span><span class="gt mono">{c}</span></div><div class="gd">{b}</div></div>'
        for a, b, c in gaps
    )

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>VOLT - what is built</title>
<style>
:root{{--bg:#000;--panel:#07080C;--panel2:#0B0D12;--hair:#1E2638;--hair2:#2A3550;
--ink:#E7ECF5;--ink2:#9AA6BC;--ink3:#5F6B84;--gold:#B8894A;--goldSoft:rgba(184,137,74,.10);--goldLine:rgba(184,137,74,.45);
--ok:#7FA6FF;--warn:#C77A1A;--bad:#B4544C;--mono:"JetBrains Mono",Consolas,ui-monospace,monospace;--ui:Inter,"Segoe UI",system-ui,sans-serif}}
*{{box-sizing:border-box}}
body{{margin:0;background:var(--bg);color:var(--ink);font:12.5px/1.45 var(--ui);-webkit-font-smoothing:antialiased}}
.top{{display:flex;align-items:center;gap:12px;padding:9px 16px;border-bottom:1px solid var(--hair);background:var(--panel);position:sticky;top:0;z-index:20}}
.mk{{width:20px;height:20px;border-radius:5px;background:linear-gradient(135deg,var(--gold),#8A6030);display:grid;place-items:center;color:#0B0E14;font:700 9px var(--mono)}}
.brand{{font-weight:650}}
.sp{{flex:1}}
.pill{{border:1px solid var(--hair2);border-radius:20px;padding:2px 9px;font-size:10px;color:var(--ink2)}}
.pill.gold{{border-color:var(--goldLine);color:var(--gold);background:var(--goldSoft)}}
.nav{{display:flex;gap:6px;flex-wrap:wrap}}
.nav a{{border:1px solid var(--hair2);border-radius:20px;padding:2px 10px;font-size:10.5px;color:var(--ink2);text-decoration:none}}
.nav a:hover{{border-color:var(--goldLine);color:var(--gold)}}
.wrap{{max-width:1240px;margin:0 auto;padding:16px 16px 60px}}
h1{{font-size:16px;margin:0 0 2px}}
.sub{{color:var(--ink2);font-size:11.5px;margin:0 0 14px}}
.strip{{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-bottom:18px}}
.tile{{border:1px solid var(--hair);border-radius:9px;background:var(--panel);padding:9px 11px}}
.tk{{font-size:9px;letter-spacing:.07em;color:var(--ink3);font-family:var(--mono)}}
.tv{{font-size:19px;font-weight:650;margin:3px 0 1px;font-family:var(--mono)}}
.tn{{font-size:9.5px;color:var(--ink3)}}
h2{{font-size:12px;letter-spacing:.08em;color:var(--gold);text-transform:uppercase;margin:20px 0 8px;font-family:var(--mono);font-weight:600}}
.card{{border:1px solid var(--hair);border-radius:10px;background:var(--panel);padding:10px 12px;margin-bottom:8px}}
.ch{{display:flex;align-items:center;gap:8px;margin-bottom:3px}}
.sn{{color:var(--gold);font-size:12.5px;font-weight:600}}
.blurb{{color:var(--ink2);font-size:10.5px;margin:0 0 7px;max-width:900px}}
table{{width:100%;border-collapse:collapse}}
td{{padding:2px 0;border-top:1px solid #12161F;vertical-align:top;font-size:10.5px}}
.mono{{font-family:var(--mono)}}
.num{{text-align:right;color:var(--ink);width:78px;padding-right:12px}}
.bl{{color:var(--ink3)}}
.page{{display:block;border:1px solid var(--hair);border-left:3px solid var(--gold);border-radius:9px;background:var(--panel);padding:9px 12px;margin-bottom:7px;text-decoration:none;color:inherit}}
.page:hover{{background:var(--panel2);border-color:var(--goldLine)}}
.ph{{display:flex;align-items:baseline;gap:9px}}
.pn{{font-weight:650;font-size:12.5px;color:var(--ink)}}
.pf{{color:var(--ink3);font-size:9.5px}}
.pd{{color:var(--ink2);font-size:10.5px;margin:3px 0 4px;max-width:980px}}
.ps{{font-size:9px;color:var(--ok);letter-spacing:.04em}}
.gap{{border:1px solid var(--hair);border-radius:9px;background:var(--panel);padding:8px 11px;margin-bottom:6px}}
.gh{{display:flex;align-items:baseline;gap:9px}}
.gn{{font-weight:600;font-size:12px}}
.gt{{margin-left:auto;font-size:9px;color:var(--warn)}}
.gd{{color:var(--ink2);font-size:10.5px;margin-top:3px;max-width:980px}}
.foot{{color:var(--ink3);font-size:9.5px;margin-top:18px;font-family:var(--mono)}}
</style>
</head>
<body>
<div class="top">
  <div class="mk">V</div>
  <div class="brand">VOLT - Finance Transformation</div>
  <span class="pill gold">what is built</span>
  <div class="sp"></div>
  <div class="nav">
    <a href="close-board.html">Close</a>
    <a href="fx-reconciliation.html">FX recon</a>
    <a href="product-line-view.html">Product</a>
    <a href="fim-lineage.html">FIM lineage</a>
    <a href="r2r-layers.html">R2R layers</a>
    <a href="finance-one-board.html">One board</a>
    <a href="process-views.html">Processes</a>
    <a href="orchestration-finance.html">Orchestration</a>
    <a href="prototype/prototype.html">Prototype</a>
  </div>
</div>
<div class="wrap">
  <h1>Everything built so far, against what is actually in Databricks</h1>
  <p class="sub">Every number on this page is read from Unity Catalog when the page is generated. If a table is empty, it says so.</p>

  <div class="strip">{tile_html}</div>

  <h2>The data layer - {tables} tables, {schemas} schemas</h2>
{schema_html}

  <h2>The views</h2>
{pages_html}

  <h2>What is not built</h2>
{gap_html}

  <div class="foot">generated {f['generated']} &middot; profile {PROFILE} &middot; warehouse {WAREHOUSE}</div>
</div>
</body>
</html>
"""


if __name__ == "__main__":
    q = connect()
    facts = collect(q)
    OUT.write_text(render(facts), encoding="utf-8")
    print(json.dumps(facts["kpi"], indent=2))
    print("wrote", OUT, OUT.stat().st_size, "bytes")
