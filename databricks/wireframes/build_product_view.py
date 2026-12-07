"""Build product-line-view.html - the business line and product cut.

Same grain as the lineage canvas (journal_entry_line), read the other way: not
"how does a posting reach a report" but "who owns the P&L behind it".

  product       journal_entry_line.product_code -> prd_product_master
  business line prd_product_master.line_of_business
  business unit prd_product_master.default_bu -> dim_business_unit
  segment       journal_entry_line.business_segment_code
  P&L           sum(credit - debit) on income_statement accounts
  volume        registry.fact_instrument balances

A journal's two legs carry the same product, so a product's P&L movement is
exactly minus its balance-sheet movement. That is double entry, not a bug, and
it is why segment and product totals reconcile to the ledger.

    DATABRICKS_CONFIG_PROFILE=my-profile python build_product_view.py
"""
import html
import json
import pathlib
import time

from databricks.sdk import WorkspaceClient
from databricks.sdk.service.sql import StatementState

PROFILE = "dbc-9e390eae-b448"
WAREHOUSE = "ca6aaf8c361c1ea6"
OUT = pathlib.Path(__file__).with_name("product-line-view.html")

PNL_SQL = """
SELECT coalesce(l.product_code, 'unassigned') AS product,
       coalesce(l.business_segment_code, 'unassigned') AS segment,
       round(sum(CASE WHEN c.financial_statement_category = 'income_statement'
                      THEN coalesce(l.credit_amount,0) - coalesce(l.debit_amount,0) ELSE 0 END), 0) AS pnl,
       round(sum(CASE WHEN c.financial_statement_category = 'income_statement'
                      THEN coalesce(l.debit_amount,0) - coalesce(l.credit_amount,0) ELSE 0 END), 0) AS cost,
       round(sum(CASE WHEN c.financial_statement_category = 'balance_sheet'
                      THEN coalesce(l.debit_amount,0) - coalesce(l.credit_amount,0) ELSE 0 END), 0) AS bs,
       count(*) AS lines,
       count(DISTINCT l.account_code) AS accounts,
       count(DISTINCT j.journal_category) AS events
FROM workspace.registry_r2r.journal_entry_line l
JOIN workspace.registry_r2r.journal_entry j ON j.journal_entry_id = l.journal_entry_id
JOIN workspace.registry_r2r.chart_of_accounts c ON c.account_code = l.account_code
GROUP BY 1,2
ORDER BY 1,2
"""

LINE_SQL = """
SELECT coalesce(l.product_code, 'unassigned') AS product,
       c.financial_statement_line_item AS fs_line,
       c.financial_statement_category AS cat,
       round(sum(coalesce(l.credit_amount,0) - coalesce(l.debit_amount,0)), 0) AS net,
       count(*) AS lines
FROM workspace.registry_r2r.journal_entry_line l
JOIN workspace.registry_r2r.chart_of_accounts c ON c.account_code = l.account_code
GROUP BY 1,2,3
"""

BOOK_SQL = """
SELECT prd_id AS product, segment, count(*) AS instruments,
       round(sum(balance_minor)/100, 0) AS balance,
       round(avg(eir_bps), 0) AS eir_bps
FROM workspace.registry.fact_instrument
GROUP BY 1,2
"""

MASTER_SQL = """
SELECT p.prd_id, p.product_group, p.line_of_business, p.default_bu,
       u.name AS business_unit_name, p.events
FROM workspace.registry.prd_product_master p
LEFT JOIN (SELECT business_unit, name FROM workspace.registry.dim_business_unit) u
  ON u.business_unit = p.default_bu
"""


COVERAGE_SQL = """
SELECT prd_id, product_group, line_of_business, events_declared, sources_mapped,
       instruments, journals, lines, accounts, fim_lines, domains,
       coverage_status, coverage_note
FROM workspace.registry.prd_coverage
ORDER BY CASE coverage_status
           WHEN 'POSTED' THEN 0
           WHEN 'INSTRUMENTED_NOT_POSTED' THEN 1
           WHEN 'POSTED_NO_BOOK' THEN 2
           ELSE 3 END,
         journals DESC, prd_id
"""

COVERAGE_GATE_SQL = """
SELECT gate, status, detail FROM workspace.registry.ops_product_gate_results ORDER BY gate
"""


EVENTS_SQL = """
SELECT m.prd_id, m.arc_id, m.accounting_event, m.declaration_source,
       coalesce(p.journals, 0) AS journals
FROM workspace.registry.map_product_to_arc m
LEFT JOIN (
  SELECT l.product_code AS prd_id, j.journal_category AS arc_id,
         count(DISTINCT l.journal_entry_id) AS journals
  FROM workspace.registry_r2r.journal_entry_line l
  JOIN workspace.registry_r2r.journal_entry j ON j.journal_entry_id = l.journal_entry_id
  WHERE l.product_code IS NOT NULL
  GROUP BY 1,2) p
  ON p.prd_id = m.prd_id AND p.arc_id = m.arc_id
ORDER BY m.prd_id, m.event_order
"""


def connect():
    client = WorkspaceClient(profile=PROFILE)

    def q(sql):
        resp = client.statement_execution.execute_statement(
            warehouse_id=WAREHOUSE, statement=sql, wait_timeout="50s")
        while resp.status.state in (StatementState.PENDING, StatementState.RUNNING):
            time.sleep(2)
            resp = client.statement_execution.get_statement(resp.statement_id)
        if resp.status.state != StatementState.SUCCEEDED:
            raise RuntimeError(str(resp.status.error)[:400])
        return resp.result.data_array or []

    return q


def num(v):
    return float(v) if v is not None else 0.0


def build(q):
    master = {}
    for r in q(MASTER_SQL):
        master[r[0]] = {"group": r[1], "lob": r[2], "bu": r[3],
                        "bu_name": r[4] or r[3], "events": int(r[5] or 0)}

    book = {}
    for r in q(BOOK_SQL):
        book[(r[0], r[1])] = {"instruments": int(r[2]), "balance": num(r[3]),
                              "eir": num(r[4])}

    cells = []
    for r in q(PNL_SQL):
        cells.append({
            "product": r[0], "segment": r[1],
            "pnl": num(r[2]), "cost": num(r[3]), "bs": num(r[4]),
            "lines": int(r[5]), "accounts": int(r[6]), "events": int(r[7]),
        })

    by_line = {}
    for r in q(LINE_SQL):
        by_line.setdefault(r[0], []).append(
            {"fs_line": r[1], "cat": r[2], "net": num(r[3]), "lines": int(r[4])})
    for p in by_line:
        by_line[p].sort(key=lambda x: -abs(x["net"]))

    products = {}
    for c in cells:
        p = products.setdefault(c["product"], {
            "product": c["product"], "pnl": 0.0, "bs": 0.0, "lines": 0,
            "accounts": 0, "events": 0, "balance": 0.0, "instruments": 0,
            "segments": {}})
        p["pnl"] += c["pnl"]; p["bs"] += c["bs"]; p["lines"] += c["lines"]
        p["accounts"] = max(p["accounts"], c["accounts"])
        p["events"] = max(p["events"], c["events"])
        p["segments"][c["segment"]] = c["pnl"]
        bk = book.get((c["product"], c["segment"]))
        if bk:
            p["balance"] += bk["balance"]; p["instruments"] += bk["instruments"]

    for p in products.values():
        m = master.get(p["product"], {})
        p["group"] = m.get("group", "")
        p["lob"] = m.get("lob", "Unassigned")
        p["bu"] = m.get("bu", "")
        p["bu_name"] = m.get("bu_name", "")
        p["fim_lines"] = by_line.get(p["product"], [])[:8]

    lobs = {}
    for p in products.values():
        l = lobs.setdefault(p["lob"], {"lob": p["lob"], "pnl": 0.0, "balance": 0.0,
                                       "products": 0, "instruments": 0})
        l["pnl"] += p["pnl"]; l["balance"] += p["balance"]
        l["products"] += 1; l["instruments"] += p["instruments"]

    coverage = [
        {"product": r[0], "group": r[1], "lob": r[2], "events": int(r[3] or 0),
         "sources": r[4] or "", "instruments": int(r[5]), "journals": int(r[6]),
         "lines": int(r[7]), "accounts": int(r[8]), "fim_lines": int(r[9]),
         "domains": int(r[10]), "status": r[11], "note": r[12] or ""}
        for r in q(COVERAGE_SQL)
    ]
    cov_gates = [{"gate": r[0], "status": r[1], "detail": r[2]}
                 for r in q(COVERAGE_GATE_SQL)]
    events = [{"product": r[0], "arc": r[1], "event_name": r[2],
               "source": r[3], "journals": int(r[4])} for r in q(EVENTS_SQL)]

    return {
        "cells": cells,
        "products": sorted(products.values(), key=lambda x: -abs(x["pnl"])),
        "lobs": sorted(lobs.values(), key=lambda x: -abs(x["pnl"])),
        "master": master,
        "segments": sorted({c["segment"] for c in cells}),
        "coverage": coverage,
        "cov_gates": cov_gates,
        "events": events,
        "generated": time.strftime("%Y-%m-%d %H:%M"),
    }


PAGE = r"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>VOLT - business line and product</title>
<style>
:root{--bg:#060609;--ink:#F2F4F8;--ink2:#A8AEB8;--ink3:#7C838E;
--src:#C09344;--event:#B23B62;--rule:#C09344;--fim:#8C4DD6;--acct:#3F6FE0;--out:#F0482F;
--pos:#7FA6FF;--neg:#E0705A;--mono:"JetBrains Mono",Consolas,ui-monospace,monospace;
--ui:"Segoe UI",Inter,system-ui,sans-serif}
*{box-sizing:border-box}
body{margin:0;color:var(--ink);font:13px/1.4 var(--ui);background:#0A0A0D}
body::before{content:"";position:fixed;inset:0;z-index:-1;background:
 radial-gradient(1100px 520px at 62% -8%,rgba(240,72,47,.10),transparent 62%),
 radial-gradient(900px 460px at 8% 42%,rgba(192,147,68,.10),transparent 60%),
 radial-gradient(820px 420px at 96% 62%,rgba(63,111,224,.10),transparent 60%),var(--bg)}
.chrome{position:sticky;top:0;z-index:30;background:rgba(10,10,13,.97);border-bottom:1px solid rgba(255,255,255,.075)}
.top{display:flex;align-items:center;gap:11px;padding:8px 16px;
background:linear-gradient(90deg,rgba(240,72,47,.92),rgba(178,59,98,.75) 62%,rgba(120,40,90,.5))}
.mk{width:22px;height:22px;border-radius:5px;background:linear-gradient(150deg,#fff,rgba(255,255,255,.55));
display:grid;place-items:center;color:#7A2238;font:800 11px var(--mono)}
.brand{font-weight:800;font-size:14px;color:#fff}
.sp{flex:1}
.pill{border:1px solid rgba(255,255,255,.35);border-radius:20px;padding:3px 10px;font-size:10px;color:#fff}
.wrap{max-width:1460px;margin:0 auto;padding:14px 16px 50px}
h1{font-size:15px;margin:0 0 2px}
.sub{color:var(--ink2);font-size:11.5px;margin:0 0 14px}
.kpis{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-bottom:16px}
.kpi{border:1px solid rgba(255,255,255,.075);border-radius:10px;padding:7px 10px;
background:linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.012))}
.kpi .k{font:9px var(--mono);letter-spacing:.07em;color:var(--ink3)}
.kpi .v{font:600 18px var(--mono);margin-top:2px}
.kpi .n{font-size:9.5px;color:var(--ink3)}
h2{font:600 11px var(--mono);letter-spacing:.09em;color:#C09344;text-transform:uppercase;margin:18px 0 8px}
table{width:100%;border-collapse:collapse;font-size:11px}
th{font:800 8.5px var(--mono);letter-spacing:.08em;color:#7C838E;text-align:right;padding:4px 6px;
border-bottom:1px solid rgba(255,255,255,.12);cursor:pointer;white-space:nowrap}
th:first-child,td:first-child{text-align:left}
td{padding:5px 6px;border-bottom:1px solid rgba(255,255,255,.05);text-align:right;white-space:nowrap}
tr:hover td{background:rgba(255,255,255,.04)}
td.name{font-weight:600}
td.sub2{color:var(--ink3);font-size:10px}
.bar{position:relative;height:6px;border-radius:3px;background:rgba(255,255,255,.07);min-width:70px}
.bar i{position:absolute;top:0;bottom:0;border-radius:3px}
.pos{color:var(--pos)}.neg{color:var(--neg)}
.pill2{display:inline-block;border-radius:20px;padding:1px 7px;font:9px var(--mono);
border:1px solid rgba(255,255,255,.16);color:#B9C0CB}
.lobrow{display:grid;grid-template-columns:200px 1fr 110px 90px;gap:10px;align-items:center;
padding:6px 0;border-bottom:1px solid rgba(255,255,255,.05)}
.lobrow .ln{font-weight:600;font-size:12px}
.lobrow .lm{font-size:9.5px;color:var(--ink3)}
.split{display:grid;grid-template-columns:1fr 380px;gap:16px;align-items:start}
.card{border:1px solid rgba(255,255,255,.075);border-radius:10px;padding:10px 12px;
background:rgba(255,255,255,.035)}
.card h3{font:800 9px var(--mono);letter-spacing:.09em;color:#7C838E;margin:0 0 7px}
.fline{display:flex;justify-content:space-between;gap:8px;padding:3px 0;font-size:10.5px;
border-bottom:1px solid rgba(255,255,255,.04)}
.fline .fl{color:#C6CCD6;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fline .fv{font-family:var(--mono);flex:none}
a.drill{display:inline-block;margin-top:9px;border:1px solid rgba(255,255,255,.2);border-radius:20px;
padding:3px 10px;font-size:10px;color:#DDE2EA;text-decoration:none}
a.drill:hover{border-color:#F0482F;color:#fff}
.note{color:var(--ink3);font-size:10px;margin-top:6px;line-height:1.45}
.tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:10px}
.tile{border:1px solid rgba(255,255,255,.075);border-radius:9px;padding:7px 10px;
background:linear-gradient(180deg,rgba(255,255,255,.05),rgba(255,255,255,.012))}
.tile .k{font:9px var(--mono);letter-spacing:.06em;color:var(--ink3)}
.tile .v{font:600 17px var(--mono);margin-top:1px}
.tile.warn{border-color:rgba(232,192,104,.4);background:rgba(232,192,104,.06)}
.st{display:inline-block;border-radius:20px;padding:1px 8px;font:9px var(--mono);
border:1px solid rgba(255,255,255,.18);color:#B9C0CB}
.st.POSTED{color:#C9D8FF;border-color:rgba(127,166,255,.55);background:rgba(127,166,255,.12)}
.st.NO_INSTRUMENTS{color:#E8D9B4;border-color:rgba(232,192,104,.5);background:rgba(232,192,104,.08)}
.st.INSTRUMENTED_NOT_POSTED,.st.POSTED_NO_BOOK{color:#FF9E86;
border-color:rgba(224,112,90,.6);background:rgba(224,112,90,.12)}
#ctable td{padding:3px 6px}
#ctable th{cursor:default}
th.l,td.l{text-align:left}
#ctable td.note2{color:var(--ink3);font-size:9.5px;text-align:left;white-space:normal;max-width:460px}
.gates{display:grid;grid-template-columns:repeat(3,1fr);gap:5px;margin-top:10px}
.gate{display:flex;gap:7px;align-items:center;border:1px solid rgba(255,255,255,.07);
border-radius:7px;padding:4px 8px;background:rgba(255,255,255,.025);font-size:10px;min-width:0}
.gate .gs{font:800 8px var(--mono);padding:1px 4px;border-radius:3px;flex:none}
.gate .gs.PASS{background:rgba(127,166,255,.2);color:#C9D8FF}
.gate .gs.FAIL{background:rgba(224,112,90,.2);color:#FF9E86}
.gate span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.foot{color:var(--ink3);font:9.5px var(--mono);margin-top:18px}
</style>
</head>
<body>
<div class="chrome">
  <div class="top">
    <div class="mk">V</div>
    <div class="brand">VOLT &middot; business line and product</div>
    <span class="pill">the same ledger, cut by owner</span>
    <div class="sp"></div>
    <a class="pill" href="fim-lineage.html" style="text-decoration:none">lineage canvas &rarr;</a>
  </div>
</div>
<div class="wrap">
  <h1>Who owns the P&amp;L behind the ledger</h1>
  <p class="sub">Product and business line view of the same journal lines the lineage canvas traces. P&amp;L is income-statement movement net of expense; volume comes from the instrument book.</p>
  <div class="kpis" id="kpis"></div>

  <h2>Coverage against the product master<span id="covhdr" style="color:#7C838E;font-weight:400;letter-spacing:0"></span></h2>
  <div class="tiles" id="covtiles"></div>
  <table id="ctable"><thead><tr>
    <th>Product</th><th>Line of business</th><th>Events declared</th><th>Sources mapped</th>
    <th>Instruments</th><th>Journals</th><th>FIM lines</th><th class="l">Status</th><th class="l">Why</th>
  </tr></thead><tbody></tbody></table>
  <div class="gates" id="covgates"></div>

  <h2>Line of business</h2>
  <div id="lobs"></div>

  <h2>Product and segment</h2>
  <div class="split">
    <div>
      <table id="ptable">
        <thead><tr>
          <th data-k="product">Product</th><th data-k="lob">Line of business</th>
          <th data-k="balance">Book</th><th data-k="pnl">P&amp;L</th>
          <th data-k="margin">P&amp;L / book</th><th data-k="events">Events</th>
          <th data-k="accounts">Accounts</th><th></th>
        </tr></thead>
        <tbody></tbody>
      </table>
      <div class="note" id="pnote"></div>
    </div>
    <div class="card" id="detail"></div>
  </div>

  <h2>Segment matrix</h2>
  <table id="mtable"><thead></thead><tbody></tbody></table>
  <div class="note">Each cell is income-statement movement for that product in that segment. Rows and columns sum to the ledger, because a journal's two legs carry the same product and segment.</div>

  <div class="foot" id="foot"></div>
</div>
<script>
const DATA = __DATA__;
const money = v => (v<0?"-":"") + "$" + Math.abs(Math.round(v)).toLocaleString();
const pct = v => (v*100).toFixed(1) + "%";

const P = DATA.products;
const totalPnl = P.reduce((t,p)=>t+p.pnl,0);
const totalBook = P.reduce((t,p)=>t+p.balance,0);
const totalEvents = P.reduce((t,p)=>t+p.events,0);
const maxAbs = Math.max(...P.map(p=>Math.abs(p.pnl)), 1);

document.getElementById("kpis").innerHTML = [
  ["NET P&L IN VIEW", money(totalPnl), "income statement movement"],
  ["PRODUCTS POSTING", covCount("POSTED") + " / " + C.length, "the rest carry no instruments"],
  ["LINES OF BUSINESS", DATA.lobs.length, "roll-up below"],
  ["INSTRUMENT BOOK", "$" + Math.round(totalBook/1e6) + "M", "sum of instrument balances"],
  ["EVENT TYPES USED", totalEvents, "distinct posting events"],
].map(k=>'<div class="kpi"><div class="k">'+k[0]+'</div><div class="v">'+k[1]+'</div><div class="n">'+k[2]+'</div></div>').join("");

const C = DATA.coverage || [];
const GATES = DATA.cov_gates || [];
const covCount = s => C.filter(c=>c.status===s).length;
const STATUS_LABEL = {POSTED:"posted", NO_INSTRUMENTS:"not instantiated",
                      INSTRUMENTED_NOT_POSTED:"unposted", POSTED_NO_BOOK:"no book"};
document.getElementById("covhdr").textContent =
  " · " + C.length + " products, " + covCount("POSTED") + " of them reach the ledger";
document.getElementById("covtiles").innerHTML = [
  ["PRODUCTS IN MASTER", C.length, "declared with events and source mappings", false],
  ["POSTED", covCount("POSTED"), "instrumented, and posting to a FIM line", false],
  ["NOT IN THIS BOOK", C.length - covCount("POSTED"),
   "no instruments, so no journal could exist", true],
  ["COVERAGE GATES", GATES.filter(g=>g.status==="PASS").length + " / " + GATES.length,
   "all must pass", false],
].map(t=>'<div class="tile'+(t[3]?" warn":"")+'"><div class="k">'+t[0]+'</div><div class="v">'
    + t[1] + '</div><div class="k" style="letter-spacing:0;font-family:var(--ui);font-size:9px">'
    + t[2] + '</div></div>').join("");

document.querySelector("#ctable tbody").innerHTML = C.map(c=>
  '<tr><td class="name">'+c.product+'<div class="sub2">'+(c.group||"")+'</div></td>'
  + '<td class="sub2" style="text-align:left">'+c.lob+'</td>'
  + '<td>'+c.events+'</td>'
  + '<td class="sub2" style="text-align:left">'+(c.sources||"—")+'</td>'
  + '<td>'+c.instruments.toLocaleString()+'</td>'
  + '<td>'+c.journals.toLocaleString()+'</td>'
  + '<td>'+c.fim_lines+'</td>'
  + '<td class="l"><span class="st '+c.status+'">'+(STATUS_LABEL[c.status]||c.status)+'</span></td>'
  + '<td class="note2" title="'+c.status+'">'+c.note+'</td></tr>').join("");

document.getElementById("covgates").innerHTML = GATES.map(g=>
  '<div class="gate"><span class="gs '+g.status+'">'+g.status+'</span>'
  + '<span title="'+g.gate+'">'+g.gate+'</span></div>').join("");

document.getElementById("lobs").innerHTML = DATA.lobs.map(l=>{
  const w = Math.abs(l.pnl)/maxAbs*100;
  const col = l.pnl>=0 ? "var(--pos)" : "var(--neg)";
  return '<div class="lobrow"><div><div class="ln">'+l.lob+'</div><div class="lm">'
    + l.products + ' products · ' + l.instruments + ' instruments</div></div>'
    + '<div class="bar"><i style="left:0;width:'+w.toFixed(1)+'%;background:'+col+'"></i></div>'
    + '<div style="text-align:right;font-family:var(--mono);font-size:11px">'+money(l.pnl)+'</div>'
    + '<div style="text-align:right;font-family:var(--mono);font-size:10px;color:#7C838E">$'
    + Math.round(l.balance/1e6)+'M book</div></div>';
}).join("");

let sortKey = "pnl", sortDir = -1;
function drawTable(){
  const rows = [...P].sort((a,b)=>{
    const va = a[sortKey], vb = b[sortKey];
    if (typeof va === "string") return va.localeCompare(vb)*sortDir;
    return (va-vb)*sortDir;
  });
  document.querySelector("#ptable tbody").innerHTML = rows.map(p=>{
    const margin = p.balance ? p.pnl/p.balance : 0;
    const w = Math.abs(p.pnl)/maxAbs*100;
    const col = p.pnl>=0 ? "var(--pos)" : "var(--neg)";
    return '<tr data-p="'+p.product+'">'
      + '<td class="name">'+p.product+'<div class="sub2">'+(p.group||"")+'</div></td>'
      + '<td class="sub2" style="text-align:left">'+p.lob+'</td>'
      + '<td>$'+Math.round(p.balance/1e6)+'M<div class="sub2">'+p.instruments+' instr</div></td>'
      + '<td class="'+(p.pnl>=0?"pos":"neg")+'"><div class="bar" style="margin-bottom:2px">'
        + '<i style="left:0;width:'+w.toFixed(1)+'%;background:'+col+'"></i></div>'+money(p.pnl)+'</td>'
      + '<td>'+pct(margin)+'</td><td>'+p.events+'</td><td>'+p.accounts+'</td>'
      + '<td><a class="drill" href="fim-lineage.html?prod='+encodeURIComponent(p.product)+'">trace</a></td></tr>';
  }).join("");
  document.querySelectorAll("#ptable tbody tr").forEach(tr=>{
    tr.onclick = () => showDetail(tr.dataset.p);
  });
}
document.querySelectorAll("#ptable th").forEach(th=>{
  th.onclick = ()=>{
    const k = th.dataset.k;
    if (k === "margin") return;
    if (sortKey === k) sortDir = -sortDir; else { sortKey = k; sortDir = k === "product" || k === "lob" ? 1 : -1; }
    drawTable();
  };
});

function showDetail(id){
  const p = P.find(x=>x.product === id);
  const d = document.getElementById("detail");
  if (!p) return;
  const ev = (DATA.events || []).filter(e=>e.product === id);
  d.innerHTML = '<h3>' + p.product + ' · ' + (p.group||"") + '</h3>'
    + '<div style="font-size:10.5px;color:#A8AEB8;margin-bottom:8px">' + p.lob
    + ' · ' + (p.bu_name || p.bu) + '</div>'
    + '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:9px">'
    + '<div><div class="sub2">P&amp;L</div><div style="font-family:var(--mono)" class="'+(p.pnl>=0?"pos":"neg")+'">'+money(p.pnl)+'</div></div>'
    + '<div><div class="sub2">Book</div><div style="font-family:var(--mono)">$'+Math.round(p.balance/1e6)+'M</div></div>'
    + '<div><div class="sub2">Journals</div><div style="font-family:var(--mono)">'+p.lines.toLocaleString()+'</div></div>'
    + '<div><div class="sub2">Accounts</div><div style="font-family:var(--mono)">'+p.accounts+'</div></div>'
    + '</div>'
    + '<h3>FIM lines this product posts to</h3>'
    + p.fim_lines.map(f=>'<div class="fline"><span class="fl">'+f.fs_line+'</span>'
        + '<span class="fv '+(f.net>=0?"pos":"neg")+'">'+money(f.net)+'</span></div>').join("")
    + '<h3 style="margin-top:10px">Declared events <span style="color:#5C6472;font-weight:400">'
      + ev.filter(e=>e.journals>0).length + ' of ' + ev.length + ' exercised</span></h3>'
    + ev.map(e=>'<div class="fline"><span class="fl">'
        + '<span style="display:inline-block;width:6px;height:6px;border-radius:50%;margin-right:6px;'
        + (e.journals>0 ? 'background:#7FA6FF' : 'border:1px solid #5C6472') + '"></span>'
        + e.arc + ' &middot; ' + (e.event_name||'') + '</span>'
        + '<span class="fv" style="color:' + (e.journals>0 ? '#C6CCD6' : '#5C6472') + '">'
        + (e.journals>0 ? e.journals.toLocaleString() : 'not posted') + '</span></div>').join("")
    + '<h3 style="margin-top:10px">Segments</h3>'
    + Object.entries(p.segments).sort((a,b)=>b[1]-a[1]).map(([s,v])=>
        '<div class="fline"><span class="fl">'+s+'</span><span class="fv '+(v>=0?"pos":"neg")+'">'+money(v)+'</span></div>').join("")
    + '<a class="drill" href="fim-lineage.html?prod='+encodeURIComponent(p.product)+'">trace this product in the lineage canvas &rarr;</a>';
}

function drawMatrix(){
  const segs = DATA.segments;
  const th = document.querySelector("#mtable thead");
  const tb = document.querySelector("#mtable tbody");
  th.innerHTML = '<tr><th>Product</th>' + segs.map(s=>'<th>'+s+'</th>').join('')
    + '<th>Total</th></tr>';
  const byKey = {};
  DATA.cells.forEach(c=>{ byKey[c.product+"|"+c.segment] = c.pnl; });
  const cellMax = Math.max(...DATA.cells.map(c=>Math.abs(c.pnl)), 1);
  tb.innerHTML = P.map(p=>{
    const cells = segs.map(s=>{
      const v = byKey[p.product+"|"+s] || 0;
      const a = Math.abs(v)/cellMax;
      const bg = v>=0 ? 'rgba(127,166,255,'+(0.06+a*0.45).toFixed(2)+')'
                      : 'rgba(224,112,90,'+(0.06+a*0.45).toFixed(2)+')';
      return '<td style="background:'+bg+'">'+(v? money(v) : "—")+'</td>';
    }).join("");
    return '<tr><td class="name">'+p.product+'</td>'+cells
      + '<td style="font-family:var(--mono)" class="'+(p.pnl>=0?"pos":"neg")+'">'+money(p.pnl)+'</td></tr>';
  }).join("");
}
document.getElementById("pnote").textContent =
  (C.length - covCount("POSTED")) + " of the " + C.length
  + " products in the master carry no instruments in this book, so they are absent rather than shown as zero. "
  + "Every product still declares the events it would raise: open one to see them.";

document.getElementById("foot").textContent =
  "generated " + DATA.generated + " from workspace.registry_r2r, workspace.registry, osfi_banks"
  + " · P&L is income-statement movement, not an allocated-margin statement: no opex is allocated to product in this data";

drawTable(); drawMatrix(); showDetail(P[0].product);
</script>
</body>
</html>
"""


if __name__ == "__main__":
    q = connect()
    payload = build(q)
    OUT.write_text(PAGE.replace("__DATA__", json.dumps(payload, ensure_ascii=False)),
                   encoding="utf-8")
    print(json.dumps({
        "products": len(payload["products"]),
        "lobs": [l["lob"] for l in payload["lobs"]],
        "master": len(payload["master"]),
        "cells": len(payload["cells"]),
        "total_pnl": sum(p["pnl"] for p in payload["products"]),
    }, indent=2))
    print("wrote", OUT, OUT.stat().st_size, "bytes")
