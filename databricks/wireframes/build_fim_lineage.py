"""Build fim-lineage.html - the FIM-style lineage canvas, from Unity Catalog.

Every hop is a real join against the pilot's tables:

    journal_entry.subledger_source_system   -> source system
    journal_entry.journal_category          -> arc_posting_rule.arc_id (business event)
    arc_posting_rule.fpr_id                 -> fpr_finance_taxonomy (FIM domain + line)
    journal_entry_line.account_code         -> chart_of_accounts (FS line item)
    osfi_banks.map_cell_to_account          -> published return cell

Ribbon width is journal count, colour is FIM domain. Nothing on the page is
typed in by hand except the emoji and the label wording.

    DATABRICKS_CONFIG_PROFILE=my-profile python build_fim_lineage.py
"""
import html
import json
import pathlib
import time

from databricks.sdk import WorkspaceClient
from databricks.sdk.service.sql import StatementState

PROFILE = "dbc-9e390eae-b448"
WAREHOUSE = "ca6aaf8c361c1ea6"
OUT = pathlib.Path(__file__).with_name("fim-lineage.html")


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


FLOW_SQL = """
SELECT j.subledger_source_system AS src,
       j.journal_category       AS arc,
       p.accounting_event       AS event_name,
       p.debit_account          AS rule_dr,
       p.credit_account         AS rule_cr,
       p.fpr_id                 AS fpr_id,
       f.l1                     AS domain,
       f.l3                     AS line_name,
       l.account_code           AS account_code,
       c.account_name           AS account_name,
       c.financial_statement_line_item AS fs_line,
       c.normal_balance         AS normal_balance,
       f.l4                     AS line4,
       l.business_segment_code  AS segment,
       l.product_code           AS product,
       count(*)                 AS journals,
       round(sum(coalesce(l.debit_amount,0)), 0)  AS dr,
       round(sum(coalesce(l.credit_amount,0)), 0) AS cr
FROM workspace.{schema}_r2r.journal_entry_line l
JOIN workspace.{schema}_r2r.journal_entry j ON j.journal_entry_id = l.journal_entry_id
JOIN workspace.{schema}.arc_posting_rule  p ON p.arc_id = j.journal_category
JOIN workspace.{schema}.fpr_finance_taxonomy f ON f.fpr_id = p.fpr_id
JOIN workspace.{schema}_r2r.chart_of_accounts c ON c.account_code = l.account_code
GROUP BY 1,2,3,4,5,6,7,8,9,10,11,12,13,14,15
ORDER BY journals DESC
"""

TREATMENT_SQL = """
SELECT p.arc_id, p.accounting_event, p.class,
       p.debit_account, p.debit_account_name, p.credit_account, p.credit_account_name,
       p.ifrs_treatment, p.us_gaap_treatment, p.posting_note,
       a.ifrs_entry, a.us_gaap_entry, a.ifrs_ref, a.us_gaap_ref,
       a.reg, a.fp_a_driver, a.ops_control, a.events_using,
       g.difference AS gaap_difference, g.severity,
       al.temenos_event_object, al.sap_object, al.tsys_object, al.murex_object
FROM workspace.{schema}.arc_posting_rule p
LEFT JOIN workspace.{schema}.arc_accounting_archetype a ON a.arc_id = p.arc_id
LEFT JOIN workspace.{schema}.arc_gaap_diff g ON g.arc_id = p.arc_id
LEFT JOIN workspace.{schema}.arc_account_event_alignment al ON al.arc_id = p.arc_id
"""

RETURN_SQL = """
SELECT m.account_code, m.return_code, count(DISTINCT m.data_point_address) AS cells
FROM workspace.osfi_banks.map_cell_to_account m
WHERE m.account_code IS NOT NULL
GROUP BY 1,2 ORDER BY 3 DESC
"""

COVERAGE_SQL = """
SELECT
  (SELECT count(*) FROM workspace.registry_r2r.journal_entry) AS journals,
  (SELECT count(*) FROM workspace.registry_r2r.journal_entry_line) AS lines,
  (SELECT count(*) FROM workspace.registry.arc_posting_rule) AS rules,
  (SELECT count(DISTINCT fpr_id) FROM workspace.registry.arc_posting_rule) AS fprs,
  (SELECT count(*) FROM workspace.registry.fpr_finance_taxonomy) AS taxonomy,
  (SELECT count(DISTINCT l1) FROM workspace.registry.fpr_finance_taxonomy) AS domains,
  (SELECT count(DISTINCT account_code) FROM workspace.registry_r2r.journal_entry_line) AS accounts,
  (SELECT count(DISTINCT account_code) FROM workspace.osfi_banks.map_cell_to_account
     WHERE account_code IS NOT NULL) AS accounts_in_returns,
  (SELECT count(DISTINCT p.fpr_id) FROM workspace.registry.arc_posting_rule p
     JOIN workspace.registry_r2r.journal_entry j ON j.journal_category = p.arc_id) AS fprs_posted,
  (SELECT count(*) FROM workspace.registry.prd_product_master) AS products_total,
  (SELECT count(DISTINCT product_code) FROM workspace.registry_r2r.journal_entry_line) AS products_posting,
  (SELECT count(DISTINCT j.journal_entry_id) FROM workspace.registry_r2r.journal_entry j
     LEFT ANTI JOIN workspace.registry.arc_posting_rule p ON p.arc_id = j.journal_category)
    AS journals_outside_lineage
"""

DOMAIN_ICON = {
    "Record to Report": "📒",
    "Procure to Pay": "🧾",
    "Product Control & Valuation": "📈",
    "Fixed Assets & Capex": "🏗️",
    "Treasury & Capital Accounting": "💰",
    "Consolidation & Group Reporting": "🧮",
    "Planning Budgeting & Forecasting": "🔮",
    "Expense Management": "💸",
    "Management & Performance Reporting": "📊",
    "Finance Data Controls & Governance": "🛡️",
    "Credit Loss & Provisioning": "⚠️",
    "Treasury Liquidity & Capital": "💧",
    "Tax": "🏛️",
    "Regulatory & Statutory Reporting": "📑",
    "Finance Strategy & Transformation": "🚀",
    "Operations & Controls": "⚙️",
    "Tax Accounting": "🧮",
    "Financial Planning & Performance": "🎯",
}

SOURCE_ICON = {
    "Temenos Transact": "🏦",
    "TSYS": "💳",
    "Murex MX.3": "📈",
}

DOMAIN_COLOUR = [
    "#E0705A", "#D9A441", "#D07FA8", "#5FA8D3", "#9B7FD4", "#D07FA8",
    "#6FC3C0", "#C9A227", "#7FA9D4", "#B08A5A", "#C09A5A", "#D46A6A",
    "#7F8FD4", "#C0A26F", "#9B8FD4", "#A87FD0", "#D4A05F", "#84A9C0",
]

PROD_COLOUR = ["#3F6FE0", "#E0705A", "#C09344", "#8C4DD6", "#B23B62",
               "#7FA6FF", "#D9A05B", "#6E7FB8", "#C4708F", "#4FA3A0"]


def build_payload(q):
    rows = q(FLOW_SQL.format(schema="registry"))
    cov = q(COVERAGE_SQL)[0]
    ret = q(RETURN_SQL)

    treatments = {}
    for r in q(TREATMENT_SQL.format(schema="registry")):
        if r[0] in treatments:
            continue
        treatments[r[0]] = {
            "event": r[1], "class": r[2],
            "dr": r[3], "dr_name": r[4], "cr": r[5], "cr_name": r[6],
            "ifrs": r[7], "usgaap": r[8], "note": r[9],
            "ifrs_entry": r[10], "usgaap_entry": r[11],
            "ifrs_ref": r[12], "usgaap_ref": r[13],
            "reg": r[14], "fpa": r[15], "control": r[16], "events_using": r[17],
            "gaap_difference": r[18], "severity": r[19],
            "objects": {"Temenos": r[20], "SAP": r[21], "TSYS": r[22], "Murex": r[23]},
        }

    try:
        products = {r[0]: {"group": r[1], "lob": r[2]} for r in q(
            "SELECT prd_id, product_group, line_of_business "
            "FROM workspace.registry.prd_product_master")}
    except Exception as failure:
        print("product names unavailable:", type(failure).__name__)
        products = {}
    domains = sorted({r[6] for r in rows})
    colour = {d: DOMAIN_COLOUR[i % len(DOMAIN_COLOUR)] for i, d in enumerate(domains)}
    prod_codes = sorted({r[14] for r in rows if r[14]})
    prod_colour = {c: PROD_COLOUR[i % len(PROD_COLOUR)] for i, c in enumerate(prod_codes)}

    return {
        "flows": [
            {
                "src": r[0], "arc": r[1], "event": r[2],
                "rule_dr": r[3], "rule_cr": r[4],
                "fpr": r[5], "domain": r[6], "line": r[7],
                "account": r[8], "account_name": r[9], "fs_line": r[10],
                "normal": r[11], "line4": r[12],
                "segment": r[13], "product": r[14], "journals": int(r[15]),
                "dr": float(r[16] or 0), "cr": float(r[17] or 0),
            }
            for r in rows
        ],
        "returns": [
            {"account": r[0], "return": r[1], "cells": int(r[2])} for r in ret
        ],
        "treatments": treatments,
        "products": products,
        "prod_colour": prod_colour,
        "colour": colour,
        "icons": DOMAIN_ICON,
        "source_icons": SOURCE_ICON,
        "coverage": {
            "journals": int(cov[0]), "lines": int(cov[1]), "rules": int(cov[2]),
            "fprs": int(cov[3]), "taxonomy": int(cov[4]), "domains": int(cov[5]),
            "accounts": int(cov[6]), "accounts_in_returns": int(cov[7]),
            "fprs_posted": int(cov[8]),
            "products_total": int(cov[9]), "products_posting": int(cov[10]),
            "journals_outside_lineage": int(cov[11]),
        },
        "generated": time.strftime("%Y-%m-%d %H:%M"),
    }


PAGE = r"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>VOLT - FIM data lineage</title>
<style>
:root{--bg:#060609;--panel:rgba(255,255,255,.04);--panel2:rgba(255,255,255,.055);
--hair:rgba(255,255,255,.075);--hair2:rgba(255,255,255,.16);
--ink:#F2F4F8;--ink2:#A8AEB8;--ink3:#7C838E;
--src:#C09344;--event:#B23B62;--rule:#C09344;--fim:#8C4DD6;--acct:#3F6FE0;--out:#F0482F;
--gold:#C09344;--goldSoft:rgba(192,147,68,.12);
--ok:#7FA6FF;--mono:"JetBrains Mono",Consolas,ui-monospace,monospace;
--ui:"Segoe UI",Inter,system-ui,sans-serif}
*{box-sizing:border-box}
body{margin:0;color:var(--ink);font:13px/1.4 var(--ui);background:#0A0A0D}
body::before{content:"";position:fixed;inset:0;z-index:-1;background:
  radial-gradient(1100px 520px at 62% -8%,rgba(240,72,47,.10),transparent 62%),
  radial-gradient(900px 460px at 8% 42%,rgba(192,147,68,.10),transparent 60%),
  radial-gradient(820px 420px at 96% 62%,rgba(63,111,224,.10),transparent 60%),
  var(--bg)}
.top{display:flex;align-items:center;gap:11px;padding:8px 16px;
background:linear-gradient(90deg,rgba(240,72,47,.92),rgba(178,59,98,.75) 62%,rgba(120,40,90,.5));
box-shadow:0 0 22px -8px rgba(240,72,47,.9)}
.mk{width:22px;height:22px;border-radius:5px;background:linear-gradient(150deg,#fff,rgba(255,255,255,.55));display:grid;place-items:center;color:#7A2238;font:800 11px var(--mono)}
.brand{font-weight:800;font-size:14px;letter-spacing:.01em;color:#fff}
.sp{flex:1}
.pill{border:1px solid var(--hair2);border-radius:20px;padding:3px 10px;font-size:10px;color:var(--ink2)}
.pill.gold{border-color:rgba(199,154,87,.5);color:var(--gold);background:var(--goldSoft)}
.filters{display:flex;flex-direction:column;gap:3px;padding:6px 16px 7px;border-top:1px solid rgba(255,255,255,.06)}
.frow{display:flex;align-items:center;gap:8px;min-width:0}
.flab{font:800 8.5px var(--mono);letter-spacing:.1em;color:#6E7684;width:58px;flex:none}
.chips{display:flex;gap:4px;flex-wrap:wrap;min-width:0}
.chip{display:flex;align-items:center;gap:5px;border:1px solid rgba(255,255,255,.14);border-radius:20px;
background:rgba(255,255,255,.04);color:#B9C0CB;font:10.5px var(--ui);padding:2px 9px;cursor:pointer}
.chip:hover{border-color:rgba(255,255,255,.32);color:#fff}
.chip.on{background:rgba(240,72,47,.18);border-color:rgba(240,72,47,.7);color:#fff}
.chip .sw{width:7px;height:7px;border-radius:2px;flex:none}
.search{background:var(--panel2);border:1px solid var(--hair2);border-radius:8px;color:var(--ink);font:11.5px var(--ui);padding:5px 9px;width:230px;outline:none}
.search:focus{border-color:var(--gold)}
.chrome{position:sticky;top:0;z-index:40;background:rgba(10,10,13,.97);border-bottom:1px solid var(--hair)}
.kpis{display:grid;grid-template-columns:repeat(7,1fr);gap:8px;padding:10px 16px 10px}
.kpi{border:1px solid var(--hair);border-radius:10px;padding:7px 10px;
background:linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.012));box-shadow:0 0 26px -18px #fff}
.kpi .k{font:9px var(--mono);letter-spacing:.07em;color:var(--ink3)}
.kpi .v{font:600 17px var(--mono);margin-top:2px}
.kpi .n{font-size:9.5px;color:var(--ink3)}
.wrap{display:grid;grid-template-columns:1fr 350px;gap:0;max-width:1720px;margin:0 auto}
.stage{position:relative;padding:6px 10px 40px;min-width:0}
canvas{display:block;width:100%}
.rail{border-left:1px solid var(--hair);padding:12px 13px 40px;position:sticky;top:52px;align-self:start;max-height:calc(100vh - 52px);overflow:auto;background:rgba(255,255,255,.03)}
.rail h3{font:600 10px var(--mono);letter-spacing:.08em;color:var(--gold);text-transform:uppercase;margin:0 0 8px}
.legend{display:flex;flex-direction:column;gap:4px;margin-bottom:14px}
.lg{display:flex;align-items:center;gap:6px;font-size:10.5px;color:var(--ink2);cursor:pointer;border-radius:5px;padding:1px 3px;min-width:0}
.lg span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lg:hover{background:var(--panel2)}
.lg .sw{width:9px;height:9px;border-radius:2px;flex:none;box-shadow:0 0 8px -1px currentColor}
.hint{color:var(--ink3);font-size:10.5px;line-height:1.5;border:1px dashed var(--hair2);border-radius:8px;padding:8px 9px;margin-bottom:12px}
#detail{font-size:11px}
#detail .dtitle{font-weight:650;font-size:12px;margin-bottom:2px}
#detail .dsub{color:var(--ink3);font-size:10px;margin-bottom:8px;font-family:var(--mono)}
.chain{border-left:2px solid var(--hair2);margin:0 0 10px 4px;padding-left:9px}
.hop{position:relative;margin-bottom:7px}
.hop:before{content:"";position:absolute;left:-14px;top:5px;width:7px;height:7px;border-radius:50%;background:var(--gold)}
.hop .hl{font-size:9px var(--mono);color:var(--ink3);letter-spacing:.06em;text-transform:uppercase}
.hop .hv{font-size:11px}
.nums{display:grid;grid-template-columns:1fr 1fr;gap:5px;margin-bottom:9px}
.num{border:1px solid var(--hair);border-radius:7px;padding:5px 7px;background:rgba(255,255,255,.05)}
.num .k{font:8.5px var(--mono);color:var(--ink3)}
.num .v{font:600 12px var(--mono)}
.tclass{font:9.5px Consolas,monospace;color:#8A9099;margin-bottom:6px}
.tblk{border-left:2px solid rgba(255,255,255,.18);padding-left:8px;margin-bottom:6px}
.thd{font:800 8.5px var(--mono);letter-spacing:.09em;color:#7C838E;margin-bottom:2px}
.ttx{font-size:10.5px;color:#D3D8E0;line-height:1.35}
.trow{display:grid;grid-template-columns:86px 1fr;gap:6px;margin-bottom:3px}
.tk{font:8.5px var(--mono);color:#7C838E;letter-spacing:.05em}
.tv{font-size:10px;color:#B9C0CB}
.sev{display:inline-block;border-radius:20px;padding:1px 8px;font:9.5px var(--mono);border:1px solid}
.sev.mat{color:#FF9E86;border-color:rgba(255,122,92,.6);background:rgba(255,122,92,.12)}
.sev.min{color:#8A9099;border-color:rgba(255,255,255,.16);background:rgba(255,255,255,.04)}
.mixrow{display:grid;grid-template-columns:9px 1fr auto;gap:6px;align-items:center;margin-bottom:3px}
.mixsw{width:7px;height:7px;border-radius:2px}
.mixl{font-size:10px;color:#C6CCD6;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mixv{font:9px var(--mono);color:#7C838E}
pre.sql{background:#070B11;border:1px solid var(--hair);border-radius:7px;padding:7px;font:9.5px/1.5 var(--mono);color:#8FA6C4;overflow:auto;max-height:150px;white-space:pre-wrap}
.foot{color:var(--ink3);font-size:9.5px;font-family:var(--mono);padding:0 16px 20px}
.node{cursor:pointer}
.node rect{transition:stroke .12s,fill .12s}
.dim{opacity:.10;transition:opacity .15s}
.hot{opacity:1}
.rib{transition:opacity .15s,stroke-width .12s}
</style>
</head>
<body>
<div class="chrome">
<div class="top">
  <div class="mk">V</div>
  <div class="brand">VOLT &middot; FIM data lineage</div>
  <span class="pill gold">live joins from Unity Catalog</span>
  <div class="sp"></div>
  <input class="search" id="q" placeholder="find an account, event or FIM line...">
</div>
<div class="filters" id="filters"></div>
</div>

<div class="kpis" id="kpis"></div>

<div class="wrap">
  <div class="stage"><canvas id="c"></canvas></div>
  <div class="rail">
    <div class="hint">Hover any node to trace its full path. Click to keep it and read the chain on this side. Ribbon width is journal count, colour is FIM domain. The thin bar along the foot of each FIM line is that line's product mix, and the rail lists the products with counts.</div>
    <h3>FIM domains</h3>
    <div class="legend" id="legend"></div>
    <h3>Selection</h3>
    <div id="detail"><span style="color:#5C6880">Nothing selected yet. Start at a source, or search for an account.</span></div>
  </div>
</div>
<div class="foot" id="foot"></div>

<script>
const DATA = __DATA__;
const STAGES = [
  {key:"src",     title:"SOURCE SYSTEMS",         icon:"🏦", c:"#C09344"},
  {key:"event",   title:"BUSINESS EVENT → RULE",  icon:"⚡", c:"#B23B62"},
  {key:"fpr",     title:"FIM LINE",               icon:"🧭", c:"#8C4DD6"},
  {key:"account", title:"LEDGER ACCOUNT",         icon:"📒", c:"#3F6FE0"},
  {key:"output",  title:"STATEMENT & RETURN",     icon:"📊", c:"#F0482F"}
];
const RAW = DATA.flows;
const PRODMAP = DATA.products || {};
const PCOL = DATA.prod_colour || {};
const colour = DATA.colour, icons = DATA.icons, sicons = DATA.source_icons;
const TREAT = DATA.treatments || {};

const F = {proc:new Set(), seg:new Set(), prod:new Set()};
let textFilter = "", highlight = null, pinned = null;

let flows = [], nodes = {}, byStage = {}, PXH = 900;

function prodLabel(code){
  const p = PRODMAP[code];
  return p && p.group ? code + " · " + p.group : code;
}
function pass(r){
  if (F.proc.size && !F.proc.has(r.domain)) return false;
  if (F.seg.size && !F.seg.has(r.segment)) return false;
  if (F.prod.size && !F.prod.has(r.product)) return false;
  if (textFilter){
    const hay = (r.src+" "+r.arc+" "+r.event+" "+r.fpr+" "+r.line+" "+r.line4+" "+r.account+" "+r.account_name+" "+r.fs_line+" "+r.domain).toLowerCase();
    if (!hay.includes(textFilter)) return false;
  }
  return true;
}

// ---- graph -------------------------------------------------------------
function buildGraph(){
  const kept = RAW.filter(pass);

  // the same hop can arrive on several product/segment rows; merge them
  const map = new Map();
  kept.forEach(r=>{
    const k = r.src+"|"+r.arc+"|"+r.fpr+"|"+r.account;
    let f = map.get(k);
    if (!f){
      f = {src:r.src, arc:r.arc, event:r.event, rule_dr:r.rule_dr, rule_cr:r.rule_cr,
           fpr:r.fpr, domain:r.domain, line:r.line, line4:r.line4, account:r.account,
           account_name:r.account_name, fs_line:r.fs_line, journals:0};
      map.set(k, f);
    }
    f.journals += r.journals;
  });
  flows = [...map.values()];

  nodes = {};
  function node(stage, id, label, meta, extra){
    const k = stage + "|" + id;
    if (!nodes[k]) nodes[k] = {k, stage, id, label, meta, extra:extra||{}, vol:0, domains:new Set()};
    return nodes[k];
  }
  flows.forEach(f=>{
    const s = node("src", f.src, f.src, "source system", {icon: sicons[f.src]||"🏦", group: f.src});
    const sev = TREAT[f.arc] && TREAT[f.arc].severity;
    const e = node("event", f.arc, (sev === "Material" ? "⚠ " : "") + f.event, f.arc,
                   {group: f.src, rule: "Dr " + f.rule_dr + " → Cr " + f.rule_cr,
                    severity: sev || ""});
    const p = node("fpr", f.fpr, f.fpr + "  " + (f.line4 || f.line || ""), f.fpr,
                   {group: f.domain, domain: f.domain, icon: icons[f.domain]||"🧭",
                    line: f.line, line4: f.line4});
    const a = node("account", f.account, f.account + " · " + f.account_name, f.fs_line,
                   {group: f.fs_line});
    const o = node("output", f.fs_line, f.fs_line, "statement line",
                   {group: "Statement", kind:"stmt"});
    [s,e,p,a,o].forEach(n=>{ n.vol += f.journals; n.domains.add(f.domain); });
    f.nodes = [s.k, e.k, p.k, a.k, o.k];
  });

  // published return cells hang off the account. Structural, not volume: a cell
  // exists whether or not a segment filter is on, so the count is cells, not journals.
  const retByAccount = {};
  DATA.returns.forEach(r=>{
    const k = "account|" + r.account;
    (retByAccount[k] = retByAccount[k] || []).push(r);
  });
  Object.keys(retByAccount).forEach(k=>{
    const n = nodes[k]; if (!n) return;
    const byReturn = {};
    retByAccount[k].forEach(r=>{ byReturn[r.return] = (byReturn[r.return]||0) + r.cells; });
    n.extra.returns = byReturn;
    Object.keys(byReturn).forEach(rc=>{
      const o = node("output", "OSFI " + rc, "OSFI " + rc, "published return",
                     {group: "Published return", kind:"ret"});
      o.vol += byReturn[rc]; o.domains.add("Regulatory & Statutory Reporting");
    });
  });

  // product rides on the journal line, not on the taxonomy: accumulate the
  // product mix onto every node the line touches so the FIM column can show
  // which products a taxonomy line actually serves.
  kept.forEach(r=>{
    ["src|"+r.src, "event|"+r.arc, "fpr|"+r.fpr,
     "account|"+r.account, "output|"+r.fs_line].forEach(k=>{
      const n = nodes[k]; if (!n) return;
      const mix = n.extra.mix || (n.extra.mix = {});
      mix[r.product] = (mix[r.product] || 0) + r.journals;
    });
  });

  layout();
}

function layout(){
  byStage = {};
  STAGES.forEach(s=> byStage[s.key] = []);

  STAGES.forEach(s=>{
    const groups = {};
    Object.values(nodes).filter(n=>n.stage===s.key).forEach(n=>{
      const g = n.extra.group || "·";
      n.group = g;
      (groups[g] = groups[g] || []).push(n);
    });
    const keys = Object.keys(groups).sort((a,b)=>{
      if (s.key === "output"){
        const ra = a === "Published return" ? 1 : 0;
        const rb = b === "Published return" ? 1 : 0;
        if (ra !== rb) return ra - rb;
      }
      const va = groups[a].reduce((t,n)=>t+n.vol,0);
      const vb = groups[b].reduce((t,n)=>t+n.vol,0);
      return vb - va;
    });
    keys.forEach(g=>{
      const members = groups[g].sort((a,b)=> b.vol - a.vol);
      if (members.length > 1){
        byStage[s.key].push({header:true, label:g, stage:s.key,
                             vol: members.reduce((t,n)=>t+n.vol,0), domains:new Set()});
      }
      members.forEach(n=> byStage[s.key].push(n));
    });
  });

  const PAD_TOP = 46, GAP = 4, HDR = 20;
  STAGES.forEach(s=>{
    let y = PAD_TOP;
    byStage[s.key].forEach(n=>{
      if (n.header){ n.h = HDR; n.y = y; y += HDR; return; }
      n.h = n.stage === "account" ? 17 : 16;
      n.y = y; y += n.h + GAP;
    });
    s.bottom = y;
  });
  PXH = Math.max(...STAGES.map(s=>s.bottom)) + 24;

  const PXW = 1160, M = 6;
  const colW = (PXW - M*2) / STAGES.length;
  STAGES.forEach((s,i)=>{ s.x = M + i*colW; s.boxW = colW - 22; });
  Object.values(nodes).forEach(n=>{ n.x = STAGES.find(x=>x.key===n.stage).x; });
  Object.values(byStage).forEach(list=> list.forEach(n=>{
    if (n.header) n.x = STAGES.find(x=>x.key===n.stage).x;
  }));
}

const PXW = 1160;
const c = document.getElementById("c");
const dpr = Math.min(window.devicePixelRatio||1, 2);
function sizeCanvas(){
  const cssW = c.parentElement.clientWidth - 20;
  c.style.height = PXH + "px";
  c.width = cssW * dpr; c.height = PXH * dpr;
  c.style.width = cssW + "px";
  const ctx = c.getContext("2d");
  ctx.setTransform(dpr,0,0,dpr,0,0);
  return {ctx, scale: cssW / PXW};
}
function esc(s){ return String(s).replace(/[&<>"]/g, m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[m])); }
function rr(ctx,x,y,w,h,r){
  r = Math.min(r, h/2);
  ctx.beginPath();
  ctx.moveTo(x+r,y); ctx.lineTo(x+w-r,y); ctx.quadraticCurveTo(x+w,y,x+w,y+r);
  ctx.lineTo(x+w,y+h-r); ctx.quadraticCurveTo(x+w,y+h,x+w-r,y+h);
  ctx.lineTo(x+r,y+h); ctx.quadraticCurveTo(x,y+h,x,y+h-r);
  ctx.lineTo(x,y+r); ctx.quadraticCurveTo(x,y,x+r,y); ctx.closePath();
}
function clip(ctx, text, maxW){
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + "…").width > maxW) t = t.slice(0,-1);
  return t + "…";
}
function stageBoxW(n){ return STAGES.find(x=>x.key===n.stage).boxW; }

function activeSet(n){
  if (!n) return null;
  const set = new Set([n.k]);
  let frontier = [n.k];
  while (frontier.length){
    const cur = frontier.pop();
    flows.forEach(f=>{
      const i = f.nodes.indexOf(cur);
      if (i > 0){ const pv = f.nodes[i-1]; if (!set.has(pv)){ set.add(pv); frontier.push(pv); } }
    });
  }
  frontier = [n.k];
  const fseen = new Set([n.k]);
  while (frontier.length){
    const cur = frontier.pop();
    flows.forEach(f=>{
      const i = f.nodes.indexOf(cur);
      if (i >= 0 && i < f.nodes.length-1){
        const nx = f.nodes[i+1];
        if (!fseen.has(nx)){ fseen.add(nx); set.add(nx); frontier.push(nx); }
      }
    });
    if (cur.startsWith("account|")){
      const nn = nodes[cur];
      if (nn && nn.extra.returns) Object.keys(nn.extra.returns).forEach(rc=> set.add("output|OSFI " + rc));
    }
  }
  return set;
}

function draw(){
  const {ctx, scale} = sizeCanvas();
  ctx.clearRect(0,0,PXW,PXH);
  ctx.save(); ctx.scale(scale, scale);

  const focus = pinned || highlight;
  const act = activeSet(focus);

  STAGES.forEach(s=>{
    ctx.fillStyle = s.c;
    ctx.globalAlpha = 0.18; ctx.fillRect(s.x, 12, s.boxW, 22); ctx.globalAlpha = 1;
    ctx.fillRect(s.x, 12, 2.5, 22);
    ctx.font = "800 9.5px Segoe UI,system-ui,sans-serif";
    ctx.fillStyle = s.c;
    ctx.fillText(s.icon + "  " + s.title, s.x + 8, 22);
    ctx.font = "9px Consolas,monospace";
    ctx.fillStyle = "#7C838E";
    ctx.fillText(byStage[s.key].filter(x=>!x.header).length + " nodes", s.x + 8, 31);
  });

  flows.forEach(f=>{
    const domCol = colour[f.domain] || "#6A7896";
    for (let i=0;i<f.nodes.length-1;i++){
      const a = nodes[f.nodes[i]], b = nodes[f.nodes[i+1]];
      if (!a || !b) continue;
      const on = act ? (act.has(a.k) && act.has(b.k)) : false;
      const x1 = a.x + stageBoxW(a), y1 = a.y + a.h/2;
      const x2 = b.x, y2 = b.y + b.h/2;
      const w = Math.max(0.6, Math.min(8, Math.log10(1+f.journals)*1.7));
      const mx = (x1+x2)/2;
      ctx.beginPath();
      ctx.moveTo(x1,y1);
      ctx.bezierCurveTo(mx,y1,mx,y2,x2,y2);
      ctx.strokeStyle = on ? domCol : (act ? domCol : "#3A4459");
      ctx.globalAlpha = act ? (on ? 0.82 : 0.045) : 0.13;
      ctx.lineWidth = on ? w*1.6 : (act ? w : w*0.8);
      ctx.stroke();
    }
  });
  ctx.globalAlpha = 1;

  STAGES.forEach(s=>{
    byStage[s.key].forEach(n=>{
      if (n.header){
        const gcol = s.key === "fpr" ? (colour[n.label] || s.c) : s.c;
        ctx.fillStyle = gcol;
        ctx.fillRect(n.x, n.y + 7, 6, 6);
        ctx.font = "800 8.5px Segoe UI,system-ui,sans-serif";
        ctx.fillStyle = "#8A9099";
        ctx.fillText(clip(ctx, n.label.toUpperCase(), s.boxW - 52), n.x + 11, n.y + 12.5);
        ctx.textAlign = "right";
        ctx.font = "9px Consolas,monospace";
        ctx.fillStyle = "#5C6472";
        ctx.fillText(n.vol.toLocaleString(), n.x + s.boxW, n.y + 12.5);
        ctx.textAlign = "left";
        return;
      }
      const w = stageBoxW(n);
      const dim = act && !act.has(n.k);
      ctx.globalAlpha = dim ? 0.16 : 1;
      const tab = (n.stage === "fpr" || n.stage === "account")
        ? (colour[[...n.domains][0]] || s.c) : s.c;
      rr(ctx, n.x, n.y, w, n.h, 3);
      ctx.fillStyle = (focus && focus.k===n.k) ? "rgba(255,255,255,.10)" : "rgba(255,255,255,.045)";
      ctx.fill();
      ctx.strokeStyle = (focus && focus.k===n.k) ? "#FFFFFF" : "rgba(255,255,255,.075)";
      ctx.lineWidth = (focus && focus.k===n.k) ? 1.1 : 0.8;
      ctx.stroke();
      ctx.fillStyle = tab;
      ctx.fillRect(n.x+1, n.y+1, 2.4, n.h-2);

      const icon = n.stage === "src" ? (n.extra.icon||"🏦")
                 : n.stage === "fpr" ? (n.extra.icon||"🧭")
                 : n.stage === "output" ? (n.extra.kind === "ret" ? "🏛️ " : "📊 ") : "";
      ctx.font = "10.5px Segoe UI,system-ui,sans-serif";
      ctx.fillStyle = "#DDE2EA";
      ctx.fillText(clip(ctx, icon + n.label, w - 52), n.x + 7, n.y + n.h/2 + 3.5);
      ctx.font = "9px Consolas,monospace";
      ctx.fillStyle = "#67748C";
      ctx.textAlign = "right";
      ctx.fillText(n.vol.toLocaleString(), n.x + w - 5, n.y + n.h/2 + 3.2);
      ctx.textAlign = "left";
      if (n.extra.mix && n.stage === "fpr"){
        const mix = Object.entries(n.extra.mix).sort((a,b)=>b[1]-a[1]);
        const tot = mix.reduce((t,x)=>t+x[1],0) || 1;
        let bx = n.x + 1.5;
        const room = w - 3;
        ctx.globalAlpha = dim ? 0.14 : 0.95;
        mix.forEach(x=>{
          const seg = room * (x[1]/tot);
          ctx.fillStyle = PCOL[x[0]] || "#5C6472";
          ctx.fillRect(bx, n.y + n.h - 3.2, Math.max(seg, 0.8), 2);
          bx += seg;
        });
      }
      ctx.globalAlpha = 1;
    });
  });
  ctx.restore();
}

// ---- interaction -------------------------------------------------------
function pick(ev){
  const rect = c.getBoundingClientRect();
  const scale = rect.width / PXW;
  const x = (ev.clientX - rect.left)/scale, y = (ev.clientY - rect.top)/scale;
  let best = null;
  Object.values(nodes).forEach(n=>{
    const w = stageBoxW(n);
    if (x>=n.x && x<=n.x+w && y>=n.y && y<=n.y+n.h){
      if (!best || n.h < best.h) best = n;
    }
  });
  return best;
}
c.addEventListener("mousemove", ev=>{
  const n = pick(ev);
  if ((n && n.k) !== (highlight && highlight.k)){ highlight = n; draw(); }
  c.style.cursor = n ? "pointer" : "default";
});
c.addEventListener("click", ev=>{
  const n = pick(ev);
  if (!n){ pinned = null; renderDetail(null); draw(); return; }
  pinned = n; renderDetail(n); draw();
});
c.addEventListener("mouseleave", ()=>{ highlight = null; draw(); });

// ---- filter bar --------------------------------------------------------
function options(){
  const proc = [...new Set(RAW.map(r=>r.domain))].sort();
  const seg = [...new Set(RAW.map(r=>r.segment))].sort();
  const tot = {};
  RAW.forEach(r=> tot[r.product] = (tot[r.product]||0) + r.journals);
  const prod = Object.keys(tot).sort((a,b)=>tot[b]-tot[a])
    .map(code=>({code, j:tot[code], label: prodLabel(code)}));
  return {proc, seg, prod};
}
function chip(group, value, label, dot){
  const on = F[group].has(value);
  return '<button class="chip' + (on ? " on" : "") + '" data-g="' + group +
         '" data-v="' + esc(value) + '">' +
         (dot ? '<span class="sw" style="background:' + dot + '"></span>' : '') +
         '<span>' + esc(label) + '</span></button>';
}
function renderFilters(){
  const o = options();
  const f = document.getElementById("filters");
  const row = (title, html) =>
    '<div class="frow"><div class="flab">' + title + '</div><div class="chips">' + html + '</div></div>';
  f.innerHTML =
    row("PROCESS",
        chip("proc", "__all", "All", null) +
        o.proc.map(d=> chip("proc", d, (icons[d]||"") + " " + d, colour[d])).join("")) +
    row("SEGMENT",
        chip("seg", "__all", "All", null) +
        o.seg.map(s=> chip("seg", s, s, null)).join("")) +
    row("PRODUCT",
        chip("prod", "__all", "All", null) +
        o.prod.map(p=> chip("prod", p.code, p.label + "  ·  " + p.j.toLocaleString(), PCOL[p.code])).join(""));
  f.querySelectorAll(".chip").forEach(b=>{
    b.onclick = ()=>{
      const g = b.dataset.g, v = b.dataset.v;
      if (v === "__all"){ F[g].clear(); }
      else if (F[g].has(v)){ F[g].delete(v); }
      else { F[g].add(v); }
      renderFilters(); buildGraph(); draw(); updateFoot(); renderDetail(pinned);
    };
  });
}
function updateFoot(){
  const total = RAW.reduce((t,r)=>t+r.journals,0);
  const shown = flows.reduce((t,f)=>t+f.journals,0);
  const activeBits = [F.proc.size? [...F.proc].join("+"):null,
                      F.seg.size? [...F.seg].join("+"):null,
                      F.prod.size? [...F.prod].join("+"):null,
                      textFilter? 'search "'+textFilter+'"':null].filter(Boolean);
  document.getElementById("foot").textContent =
    "generated " + DATA.generated + " from workspace.registry, registry_r2r, osfi_banks · "
    + flows.length + " flows · " + shown.toLocaleString() + " of " + total.toLocaleString() + " journals"
    + (activeBits.length ? " · filtered by " + activeBits.join(" · ") : " · no filter");
}
document.getElementById("q").addEventListener("input", e=>{
  textFilter = e.target.value.trim().toLowerCase();
  buildGraph(); draw(); updateFoot();
});

// ---- side rail ---------------------------------------------------------
function stageTitle(k){
  const s = STAGES.find(x=>x.key===k);
  return s ? s.title : k;
}
function treatBlock(arc){
  const t = TREAT[arc];
  if (!t) return '';
  const row = (k, v) => v ? '<div class="trow"><div class="tk">' + k + '</div><div class="tv">' + esc(v) + '</div></div>' : '';
  const sev = t.severity || (t.gaap_difference ? "" : "");
  const sevChip = sev
    ? '<span class="sev ' + (sev === "Material" ? "mat" : "min") + '">' + esc(sev) + ' GAAP gap</span>'
    : '<span class="sev min">no GAAP gap recorded</span>';
  const objs = Object.entries(t.objects || {}).filter(([k,v]) => v && v !== 'n/a')
    .map(([k,v]) => row(k, String(v).slice(0, 150))).join("");
  return '<h3 style="font:600 10px Consolas,monospace;letter-spacing:.08em;color:#C09344;margin:10px 0 6px">TREATMENT</h3>'
    + '<div class="tclass">' + esc(t.class || "") + ' · ' + esc(t.dr) + ' → ' + esc(t.cr) + '</div>'
    + '<div class="tblk"><div class="thd">IFRS' + (t.ifrs_ref ? ' · ' + esc(t.ifrs_ref) : '') + '</div>'
    + '<div class="ttx">' + esc(t.ifrs_entry || t.ifrs || "") + '</div></div>'
    + '<div class="tblk"><div class="thd">US GAAP' + (t.usgaap_ref ? ' · ' + esc(t.usgaap_ref) : '') + '</div>'
    + '<div class="ttx">' + esc(t.usgaap_entry || t.usgaap || "") + '</div></div>'
    + '<div style="margin:2px 0 8px">' + sevChip + '</div>'
    + (t.gaap_difference ? '<div class="ttx" style="margin-bottom:8px">' + esc(t.gaap_difference) + '</div>' : '')
    + row("Ops control", t.control) + row("FP&A driver", t.fpa) + row("Reg line", t.reg)
    + row("Events using rule", t.events_using)
    + (objs ? '<div class="thd" style="margin-top:7px">NATIVE OBJECTS</div>' + objs : '');
}
function renderDetail(n){
  const d = document.getElementById("detail");
  if (!n){ d.innerHTML = '<span style="color:#7C838E">Nothing selected. Pick a source, or filter above and click any node.</span>'; return; }
  const sample = flows.find(f=>f.nodes && f.nodes.includes(n.k));
  let hops = "";
  if (sample){
    const labels = [
      ["Source system", sample.src],
      ["Business event", sample.event + "  (" + sample.arc + ")"],
      ["Posting rule", "Dr " + sample.rule_dr + "  →  Cr " + sample.rule_cr],
      ["FIM line", sample.fpr + "  " + (sample.line4 || sample.line || "")],
      ["Domain", sample.domain],
      ["Ledger account", sample.account + " · " + sample.account_name],
      ["Statement line", sample.fs_line]
    ];
    hops = labels.map(l=>'<div class="hop"><div class="hl">'+l[0]+'</div><div class="hv">'+esc(l[1])+'</div></div>').join("");
  }
  const num = (k,v)=>'<div class="num"><div class="k">'+k+'</div><div class="v">'+v+'</div></div>';
  const arcId = sample ? sample.arc : (n.stage === "event" ? n.id : null);
  const treat = arcId ? treatBlock(arcId) : '';
  const returns = (n.extra && n.extra.returns) ? Object.entries(n.extra.returns).map(([rc,c])=>rc+" ("+c+" cells)").join(", ") : "";
  const mix = (n.extra && n.extra.mix) ? Object.entries(n.extra.mix).sort((a,b)=>b[1]-a[1]) : [];
  const mixTot = mix.reduce((t,x)=>t+x[1],0) || 1;
  const mixBlock = mix.length
    ? '<h3 style="font:600 10px Consolas,monospace;letter-spacing:.08em;color:#C09344;margin:0 0 6px">PRODUCTS ON THIS NODE</h3>'
      + mix.map(([code,j])=>
          '<div class="mixrow"><span class="mixsw" style="background:'+(PCOL[code]||"#5C6472")+'"></span>'
          + '<span class="mixl" title="'+esc(code)+'">'+esc(prodLabel(code))+'</span>'
          + '<span class="mixv">'+j.toLocaleString()+' · '+Math.round(j/mixTot*100)+'%</span></div>').join("")
      + '<div style="height:7px"></div>'
    : "";
  d.innerHTML =
    '<div class="dtitle">'+esc(n.label)+'</div>'+
    '<div class="dsub">'+esc(stageTitle(n.stage))+'  ·  '+esc(n.meta||"")+'</div>'+
    '<div class="nums">'+num("JOURNALS IN VIEW", n.vol.toLocaleString())+num("DOMAINS", n.domains.size)+'</div>'+
    (returns ? '<div class="num" style="grid-column:1/-1;margin-bottom:9px"><div class="k">PUBLISHED RETURN CELLS</div><div class="v" style="font-size:10.5px;font-family:Segoe UI">'+esc(returns)+'</div></div>' : '')+
    mixBlock+
    (sample? '<h3 style="font:600 10px Consolas,monospace;letter-spacing:.08em;color:#C09344;margin:0 0 7px">EXAMPLE PATH</h3><div class="chain">'+hops+'</div>' : '')+
    treat+
    '<h3 style="font:600 10px Consolas,monospace;letter-spacing:.08em;color:#C09344;margin:10px 0 6px">THE JOIN</h3>'+
    '<pre class="sql">journal_entry.subledger_source_system\n  -&gt; journal_entry.journal_category = arc_posting_rule.arc_id\n  -&gt; arc_posting_rule.fpr_id = fpr_finance_taxonomy.fpr_id\n  -&gt; journal_entry_line.account_code = chart_of_accounts.account_code\n  -&gt; map_cell_to_account.account_code = published cell\n\nfilters ride on the same grain:\n  journal_entry_line.business_segment_code\n  journal_entry_line.product_code</pre>';
}

// ---- kpis & legend -----------------------------------------------------
const kp = DATA.coverage;
document.getElementById("kpis").innerHTML = [
  ["JOURNALS TRACED", kp.journals.toLocaleString(),
   (kp.journals - kp.journals_outside_lineage).toLocaleString()
     + " resolve to a FIM line · " + kp.journals_outside_lineage
     + " is the go-live book seed"],
  ["LEDGER LINES", kp.lines.toLocaleString(), "with account and segment"],
  ["POSTING RULES", kp.rules, "event to Dr/Cr"],
  ["FIM LINES USED", kp.fprs_posted + " / " + kp.taxonomy, kp.fprs + " referenced by a rule"],
  ["ACCOUNTS TOUCHED", kp.accounts, "of 204 in the chart"],
  ["PRODUCTS POSTING", kp.products_posting + " / " + kp.products_total, "the rest carry no journals"],
  ["ACCOUNTS WITH CELLS", kp.accounts_in_returns, "have a published return cell"],
].map(k=>'<div class="kpi"><div class="k">'+k[0]+'</div><div class="v">'+k[1]+'</div><div class="n">'+k[2]+'</div></div>').join("");

const legend = document.getElementById("legend");
const domainCounts = {};
RAW.forEach(f=>{ domainCounts[f.domain] = (domainCounts[f.domain]||0) + f.journals; });
Object.entries(domainCounts).sort((a,b)=>b[1]-a[1]).forEach(([d,v])=>{
  const el = document.createElement("div");
  el.className = "lg";
  el.innerHTML = '<span class="sw" style="background:'+colour[d]+'"></span><span>'
    + (icons[d]||"") + " " + esc(d) + '</span><span style="margin-left:auto;color:#5C6472;font-family:Consolas,monospace;flex:none">'+v.toLocaleString()+'</span>';
  el.onclick = ()=>{
    F.proc.clear(); F.proc.add(d);
    renderFilters(); buildGraph(); draw(); updateFoot(); renderDetail(null);
  };
  legend.appendChild(el);
});

renderFilters();
buildGraph();
draw();
updateFoot();
renderDetail(null);
window.addEventListener("resize", draw);

</script>
</body>
</html>
"""


if __name__ == "__main__":
    q = connect()
    payload = build_payload(q)
    payload["flows"] = [f for f in payload["flows"] if f["fpr"] and f["domain"]]
    # the KPI must count what the canvas draws, not what the rules reference
    payload["coverage"]["fprs_posted"] = len({f["fpr"] for f in payload["flows"]})
    page = PAGE.replace("__DATA__", json.dumps(payload, ensure_ascii=False))
    OUT.write_text(page, encoding="utf-8")
    print(json.dumps(payload["coverage"], indent=2))
    print("flows:", len(payload["flows"]), "| domains:", len(payload["colour"]),
          "| returns:", len(payload["returns"]))
    print("wrote", OUT, OUT.stat().st_size, "bytes")
