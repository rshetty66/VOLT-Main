"""Build close-board.html - BD0 to BD7, planned against actual, and the bridge.

Reads workspace.registry_close. Task status is whatever the build derived from
the data; nothing on this page is typed in.

    DATABRICKS_CONFIG_PROFILE=my-profile python build_close_board.py
"""
import json
import pathlib
import time

from databricks.sdk import WorkspaceClient
from databricks.sdk.service.sql import StatementState

PROFILE = "dbc-9e390eae-b448"
WAREHOUSE = "ca6aaf8c361c1ea6"
OUT = pathlib.Path(__file__).with_name("close-board.html")

STAGES = """
SELECT stage_code, stage_name, purpose, stage_order
FROM workspace.registry_close.dim_close_stage ORDER BY stage_order
"""
TASKS = """
SELECT period_name, stage_code, task_name, task_type, owner_role, status,
       completed_bd, due_bd, evidence
FROM workspace.registry_close.fact_close_task
ORDER BY period_name, stage_code, task_name
"""
FORECAST = """
SELECT period_name, banking_day, tasks_total, tasks_complete, pct_complete
FROM workspace.registry_close.fact_close_forecast
ORDER BY period_name, banking_day
"""
CONSOL = """
SELECT period_name, entities, pre_consolidation_total, eliminations,
       post_consolidation_total, translation_reserve, run_status
FROM workspace.registry_close.fact_consolidation_run ORDER BY period_name
"""
ADJ = """
SELECT adjustment_id, period_name, instrument_id, account_code, amount, reason,
       prepared_by, approved_by, status, reversal_of
FROM workspace.registry_close.fact_instrument_adjustment ORDER BY adjustment_id
"""
GATES = """
SELECT gate, status, detail FROM workspace.registry_close.ops_close_gate_results ORDER BY gate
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


def f(v):
    return float(v) if v is not None else 0.0


def i(v):
    return int(float(v)) if v not in (None, "", "null") else None


def build(q):
    stages = [{"code": r[0], "name": r[1], "purpose": r[2], "order": int(r[3])} for r in q(STAGES)]
    tasks = [
        {"period": r[0], "stage": r[1], "task": r[2], "type": r[3], "owner": r[4],
         "status": r[5], "completed_bd": i(r[6]), "due_bd": i(r[7]), "evidence": r[8]}
        for r in q(TASKS)
    ]
    forecast = [
        {"period": r[0], "bd": int(r[1]), "total": int(r[2]), "complete": int(r[3]),
         "pct": f(r[4])}
        for r in q(FORECAST)
    ]
    consol = [
        {"period": r[0], "entities": int(r[1]), "pre": f(r[2]), "elim": f(r[3]),
         "post": f(r[4]), "cta": f(r[5]), "status": r[6]}
        for r in q(CONSOL)
    ]
    adjustments = [
        {"id": r[0], "period": r[1], "instrument": r[2], "account": r[3],
         "amount": f(r[4]), "reason": r[5], "prepared": r[6], "approved": r[7],
         "status": r[8], "reversal_of": r[9]}
        for r in q(ADJ)
    ]
    gates = [{"gate": r[0], "status": r[1], "detail": r[2]} for r in q(GATES)]

    periods = sorted({t["period"] for t in tasks})
    planned = []
    for period in periods:
        rows = [t for t in tasks if t["period"] == period]
        total = len(rows) or 1
        for bd in range(0, 8):
            due = sum(1 for t in rows if (t["due_bd"] or 99) <= bd)
            planned.append({"period": period, "bd": bd, "planned_pct": round(due / total, 4)})

    latest = periods[-1]
    stage_stats = []
    for st in stages:
        rows = [t for t in tasks if t["period"] == latest and t["stage"] == st["code"]]
        stage_stats.append({
            "code": st["code"], "name": st["name"],
            "complete": sum(1 for t in rows if t["status"] == "COMPLETE"),
            "total": len(rows),
        })

    return {
        "stages": stages, "tasks": tasks, "forecast": forecast, "consol": consol,
        "adjustments": adjustments, "gates": gates, "planned": planned,
        "stage_stats": stage_stats, "periods": periods,
        "generated": time.strftime("%Y-%m-%d %H:%M"),
    }


PAGE = r"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>VOLT - close and consolidation</title>
<style>
:root{--ink:#F2F4F8;--ink2:#A8AEB8;--ink3:#7C838E;--pos:#7FA6FF;--neg:#E0705A;--warn:#E8C068;
--gold:#C09344;--mono:"JetBrains Mono",Consolas,ui-monospace,monospace;
--ui:"Segoe UI",Inter,system-ui,sans-serif}
*{box-sizing:border-box}
body{margin:0;color:var(--ink);font:13px/1.4 var(--ui);background:#0A0A0D}
body::before{content:"";position:fixed;inset:0;z-index:-1;background:
 radial-gradient(1100px 520px at 62% -8%,rgba(240,72,47,.10),transparent 62%),
 radial-gradient(900px 460px at 8% 42%,rgba(192,147,68,.10),transparent 60%),
 radial-gradient(820px 420px at 96% 62%,rgba(63,111,224,.10),transparent 60%),#060609}
.top{display:flex;align-items:center;gap:11px;padding:8px 16px;position:sticky;top:0;z-index:30;
background:linear-gradient(90deg,rgba(240,72,47,.92),rgba(178,59,98,.75) 62%,rgba(120,40,90,.5))}
.mk{width:22px;height:22px;border-radius:5px;background:linear-gradient(150deg,#fff,rgba(255,255,255,.55));
display:grid;place-items:center;color:#7A2238;font:800 11px var(--mono)}
.brand{font-weight:800;font-size:14px;color:#fff}
.sp{flex:1}
.pill{border:1px solid rgba(255,255,255,.35);border-radius:20px;padding:3px 10px;font-size:10px;
color:#fff;text-decoration:none}
.wrap{max-width:1560px;margin:0 auto;padding:12px 16px 34px}
h1{font-size:15px;margin:0 0 2px}
.sub{color:var(--ink2);font-size:11.5px;margin:0 0 10px}
.kpis{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-bottom:10px}
.kpi{border:1px solid rgba(255,255,255,.075);border-radius:10px;padding:6px 10px;
background:linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.012))}
.kpi .k{font:9px var(--mono);letter-spacing:.07em;color:var(--ink3)}
.kpi .v{font:600 16px var(--mono);margin-top:1px}
.kpi .n{font-size:9px;color:var(--ink3)}
h2{font:600 11px var(--mono);letter-spacing:.09em;color:var(--gold);text-transform:uppercase;
margin:12px 0 6px}
.lane{display:grid;grid-template-columns:repeat(8,1fr);gap:6px}
.stage{border:1px solid rgba(255,255,255,.08);border-radius:9px;padding:6px;background:rgba(255,255,255,.03);
display:flex;flex-direction:column;gap:4px}
.stage.full{border-color:rgba(127,166,255,.5);background:rgba(127,166,255,.07)}
.stage.part{border-color:rgba(232,192,104,.45);background:rgba(232,192,104,.05)}
.sh{display:flex;align-items:baseline;gap:5px}
.sc{font:800 10.5px var(--mono);color:#fff}
.sn{font-size:9px;color:var(--ink2);line-height:1.15}
.task{border:1px solid rgba(255,255,255,.07);border-radius:5px;padding:2px 4px;font-size:9px;
line-height:1.2;color:#C6CCD6;background:rgba(255,255,255,.03)}
.task.done{border-color:rgba(127,166,255,.45);color:#C9D8FF;background:rgba(127,166,255,.10)}
.task.open{border-color:rgba(232,192,104,.4);color:#E8D9B4;background:rgba(232,192,104,.07)}
.task .bd{float:right;font-family:var(--mono);font-size:8px;color:var(--ink3)}
.charts{display:grid;grid-template-columns:1.15fr .85fr 1fr;gap:10px}
.card{border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:8px 10px;
background:rgba(255,255,255,.03);display:flex;flex-direction:column;min-width:0}
.card h3{font:800 9px var(--mono);letter-spacing:.09em;color:#7C838E;margin:0 0 4px;
display:flex;align-items:baseline;gap:8px}
.card h3 .lg{margin-left:auto;font-weight:400;letter-spacing:0;color:#5C6472;font-size:9px}
.split2{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px}
.legend{display:flex;gap:10px;font-size:9px;color:#8A9099;margin-top:auto;padding-top:3px}
.legend i{display:inline-block;width:8px;height:3px;border-radius:2px;margin-right:4px;vertical-align:middle}
.gates{display:grid;grid-template-columns:repeat(3,1fr);gap:5px}
.gate{display:flex;gap:6px;align-items:center;border:1px solid rgba(255,255,255,.07);
border-radius:7px;padding:4px 8px;background:rgba(255,255,255,.025);font-size:10px;min-width:0}
.gate .st{font:800 8px var(--mono);padding:1px 4px;border-radius:3px;flex:none}
.gate .st.PASS{background:rgba(127,166,255,.2);color:#C9D8FF}
.gate .st.FAIL{background:rgba(224,112,90,.2);color:#FF9E86}
.gate span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gate .gd{color:#5C6472;margin-left:auto;font-family:var(--mono);font-size:8.5px;flex:none}
table{width:100%;border-collapse:collapse;font-size:10px}
th{font:800 8px var(--mono);color:#7C838E;text-align:right;padding:2px 5px;
border-bottom:1px solid rgba(255,255,255,.12);white-space:nowrap}
th.l,td.l{text-align:left}
td{padding:2px 5px;border-bottom:1px solid rgba(255,255,255,.04);text-align:right;white-space:nowrap}
.pos{color:var(--pos)}.neg{color:var(--neg)}
.foot{color:var(--ink3);font:9.5px var(--mono);margin-top:12px}
</style>
</head>
<body>
<div class="top">
  <div class="mk">V</div>
  <div class="brand">VOLT &middot; close and consolidation</div>
  <span class="pill">BD0 to BD7 &middot; status derived from data</span>
  <div class="sp"></div>
  <a class="pill" href="fx-reconciliation.html">FX recon</a>
  <a class="pill" href="fim-lineage.html">lineage</a>
</div>
<div class="wrap">
  <h1>The month-end sequence, planned against actual, and where it lands</h1>
  <p class="sub">Each task is complete because the data says so. Controller sign-off stays open by design.</p>
  <div class="kpis" id="kpis"></div>

  <h2>Banking day plan</h2>
  <div class="lane" id="lane"></div>

  <h2>Planned against actual</h2>
  <div class="charts">
    <div class="card">
      <h3>CUMULATIVE COMPLETION<span class="lg">actual vs planned</span></h3>
      <svg id="curve" viewBox="0 0 420 165" style="width:100%;height:158px"></svg>
      <div class="legend"><span><i style="background:#7FA6FF"></i>actual</span>
        <span><i style="background:rgba(255,255,255,.3)"></i>planned</span></div>
    </div>
    <div class="card">
      <h3>SEQUENCE STATE</h3>
      <svg id="donut" viewBox="0 0 200 165" style="width:100%;height:150px"></svg>
      <div class="legend" id="donutlg"></div>
    </div>
    <div class="card">
      <h3>CONSOLIDATION BRIDGE</h3>
      <svg id="waterfall" viewBox="0 0 340 165" style="width:100%;height:158px"></svg>
      <div class="legend"><span><i style="background:#7FA6FF"></i>balance</span>
        <span><i style="background:#E0705A"></i>eliminated</span>
        <span><i style="background:#8C4DD6"></i>reserve</span></div>
    </div>
  </div>

  <div class="split2">
    <div class="card">
      <h3>TASKS BY STAGE<span class="lg" id="stagelg"></span></h3>
      <svg id="bars" viewBox="0 0 520 175" style="width:100%;height:172px"></svg>
    </div>
    <div class="card">
      <h3>INSTRUMENT-LEVEL ADJUSTMENTS<span class="lg">approved pairs</span></h3>
      <svg id="adjsvg" viewBox="0 0 520 96" style="width:100%;height:92px"></svg>
      <table><thead><tr><th class="l">Adjustment</th><th class="l">Instrument</th>
        <th>Amount</th><th class="l">Approved</th></tr></thead><tbody id="adjrows"></tbody></table>
    </div>
  </div>

  <h2>Gates<span style="color:#7C838E;font-weight:400" id="gatecount"></span></h2>
  <div class="gates" id="gates"></div>
  <div class="foot" id="foot"></div>
</div>
<script>
const DATA = __DATA__;
const money = v => (v<0?"-":"") + "$" + Math.abs(Math.round(v)).toLocaleString();
const pct = v => Math.round(v*100) + "%";
const BLUE = "#7FA6FF", CORAL = "#E0705A", AMBER = "#E8C068", PURPLE = "#8C4DD6";

const period = DATA.periods[DATA.periods.length-1];
const tasks = DATA.tasks.filter(t=>t.period===period);
const done = tasks.filter(t=>t.status==="COMPLETE").length;

document.getElementById("kpis").innerHTML = [
  ["CLOSING PERIOD", period, DATA.periods.length + " periods loaded"],
  ["TASKS COMPLETE", done + " / " + tasks.length, pct(done/tasks.length) + " of the sequence"],
  ["LAST TASK LANDS", "BD" + Math.max(...tasks.map(t=>t.due_bd)), "plan, all stages"],
  ["ADJUSTMENTS", DATA.adjustments.length, DATA.adjustments.filter(a=>a.reversal_of).length + " with a reversal"],
  ["CLOSE GATES", DATA.gates.filter(g=>g.status==="PASS").length + " / " + DATA.gates.length, "all must pass"],
].map(k=>'<div class="kpi"><div class="k">'+k[0]+'</div><div class="v">'+k[1]+'</div><div class="n">'+k[2]+'</div></div>').join("");

document.getElementById("lane").innerHTML = DATA.stages.map(s=>{
  const rows = tasks.filter(t=>t.stage===s.code);
  const ok = rows.filter(t=>t.status==="COMPLETE").length;
  const cls = ok===rows.length ? "full" : (ok>0 ? "part" : "");
  return '<div class="stage '+cls+'"><div class="sh"><span class="sc">'+s.code+'</span>'
    + '<span class="sn">'+s.name+'</span></div>'
    + rows.map(t=>'<div class="task '+(t.status==="COMPLETE"?"done":"open")+'">'
        + '<span class="bd">BD'+t.due_bd+'</span>'+t.task+'</div>').join("")
    + '</div>';
}).join("");

// planned vs actual
(function(){
  const W=420,H=165,L=34,B=22,T=12,R=10;
  const act = DATA.forecast.filter(f=>f.period===period);
  const plan = DATA.planned.filter(p=>p.period===period);
  const x = bd => L + (bd/7)*(W-L-R);
  const y = p => H-B - p*(H-B-T);
  let out = '<defs><linearGradient id="ga" x1="0" y1="0" x2="0" y2="1">'
    + '<stop offset="0%" stop-color="'+BLUE+'" stop-opacity=".34"/>'
    + '<stop offset="100%" stop-color="'+BLUE+'" stop-opacity="0"/></linearGradient></defs>';
  [0,.25,.5,.75,1].forEach(g=>{
    out += '<line x1="'+L+'" y1="'+y(g).toFixed(1)+'" x2="'+(W-R)+'" y2="'+y(g).toFixed(1)+'" stroke="rgba(255,255,255,.07)"/>'
      + '<text x="'+(L-5)+'" y="'+(y(g)+3).toFixed(1)+'" fill="#5C6472" font-size="7.5" text-anchor="end" font-family="Consolas,monospace">'+pct(g)+'</text>';
  });
  const ap = act.map((a,i)=>(i?"L":"M")+x(a.bd).toFixed(1)+" "+y(a.pct).toFixed(1)).join(" ");
  const pp = plan.map((a,i)=>(i?"L":"M")+x(a.bd).toFixed(1)+" "+y(a.planned_pct).toFixed(1)).join(" ");
  out += '<path d="'+ap+' L'+x(7).toFixed(1)+' '+y(0)+' L'+x(0).toFixed(1)+' '+y(0)+' Z" fill="url(#ga)"/>';
  out += '<path d="'+pp+'" fill="none" stroke="rgba(255,255,255,.3)" stroke-width="1.2" stroke-dasharray="3 3"/>';
  out += '<path d="'+ap+'" fill="none" stroke="'+BLUE+'" stroke-width="2"/>';
  act.forEach(a=>{
    out += '<circle cx="'+x(a.bd).toFixed(1)+'" cy="'+y(a.pct).toFixed(1)+'" r="2.6" fill="'+BLUE+'"/>'
      + '<text x="'+x(a.bd).toFixed(1)+'" y="'+(y(a.pct)-7).toFixed(1)+'" fill="#C9D8FF" font-size="7.5" text-anchor="middle" font-family="Consolas,monospace">'+pct(a.pct)+'</text>'
      + '<text x="'+x(a.bd).toFixed(1)+'" y="'+(H-7)+'" fill="#5C6472" font-size="7.5" text-anchor="middle" font-family="Consolas,monospace">BD'+a.bd+'</text>';
  });
  document.getElementById("curve").innerHTML = out;
})();

// donut
(function(){
  const total = tasks.length, open = total-done;
  const cx=100, cy=80, r=50, sw=15;
  const circ = 2*Math.PI*r, frac = total ? done/total : 0;
  let out = '<circle cx="'+cx+'" cy="'+cy+'" r="'+r+'" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="'+sw+'"/>'
    + '<circle cx="'+cx+'" cy="'+cy+'" r="'+r+'" fill="none" stroke="'+BLUE+'" stroke-width="'+sw+'"'
    + ' stroke-dasharray="'+(circ*frac).toFixed(1)+' '+(circ*(1-frac)).toFixed(1)+'"'
    + ' transform="rotate(-90 '+cx+' '+cy+')"/>'
    + '<text x="'+cx+'" y="'+(cy+3)+'" fill="#F2F4F8" font-size="24" text-anchor="middle" font-family="Consolas,monospace">'+done+'</text>'
    + '<text x="'+cx+'" y="'+(cy+17)+'" fill="#7C838E" font-size="7.5" text-anchor="middle" font-family="Consolas,monospace">OF '+total+'</text>';
  const openTask = tasks.filter(t=>t.status!=="COMPLETE");
  if (openTask.length){
    out += '<text x="'+cx+'" y="'+(cy+34)+'" fill="'+AMBER+'" font-size="7" text-anchor="middle">'
      + (openTask[0].task.length>26 ? openTask[0].task.slice(0,26)+"..." : openTask[0].task) + '</text>';
  }
  document.getElementById("donut").innerHTML = out;
  document.getElementById("donutlg").innerHTML =
    '<span><i style="background:'+BLUE+'"></i>'+done+' complete</span>'
    + '<span><i style="background:rgba(255,255,255,.15)"></i>'+open+' open</span>';
})();

// waterfall
(function(){
  const c = DATA.consol.find(x=>x.period===period) || DATA.consol[0];
  const steps = [
    {label:"Pre", value:c.pre, kind:"base"},
    {label:"Elim", value:-Math.abs(c.elim), kind:"neg"},
    {label:"Post", value:c.post, kind:"base"},
    {label:"CTA", value:c.cta, kind:"alt"},
  ];
  const W=340,H=165,B=28,T=16,L=10,R=10;
  const max = Math.max(...steps.map(s=>Math.abs(s.value)), 1);
  const slot = (W-L-R)/steps.length, bw = slot-12;
  const baseH = Math.abs(steps[0].value)/max*(H-B-T);
  let out = "";
  steps.forEach((s,i)=>{
    const x = L + i*slot + 6;
    const h = Math.abs(s.value)/max*(H-B-T);
    const y0 = s.kind==="neg" ? T + baseH - h : H-B-h;
    const col = s.kind==="neg" ? CORAL : (s.kind==="alt" ? PURPLE : BLUE);
    out += '<rect x="'+x.toFixed(1)+'" y="'+y0.toFixed(1)+'" width="'+bw.toFixed(1)+'" height="'+Math.max(h,1).toFixed(1)+'" rx="2" fill="'+col+'" opacity=".85"/>'
      + '<text x="'+(x+bw/2).toFixed(1)+'" y="'+(y0-4).toFixed(1)+'" fill="#DCE4F0" font-size="7.5" text-anchor="middle" font-family="Consolas,monospace">'
      + (s.value<0?"-":"")+"$"+Math.abs(Math.round(s.value/1000))+"k</text>"
      + '<text x="'+(x+bw/2).toFixed(1)+'" y="'+(H-10)+'" fill="#7C838E" font-size="7.5" text-anchor="middle">'+s.label+'</text>';
  });
  out += '<line x1="'+L+'" y1="'+(H-B)+'" x2="'+(W-R)+'" y2="'+(H-B)+'" stroke="rgba(255,255,255,.15)"/>';
  document.getElementById("waterfall").innerHTML = out;
})();

// tasks by stage
(function(){
  const rows = DATA.stage_stats;
  const W=520, rowH=20, L=40, R=40, T=6;
  const wTot = W-L-R;
  let out = "";
  rows.forEach((r,i)=>{
    const y = T + i*rowH;
    const wc = r.total ? (r.complete/r.total)*wTot : 0;
    const wo = wTot - wc;
    out += '<text x="'+(L-6)+'" y="'+(y+9)+'" fill="#8A9099" font-size="8.5" text-anchor="end" font-family="Consolas,monospace">'+r.code+'</text>'
      + '<rect x="'+L+'" y="'+y+'" width="'+wc.toFixed(1)+'" height="10" rx="2" fill="'+BLUE+'" opacity=".85"/>'
      + (wo>0.5?'<rect x="'+(L+wc).toFixed(1)+'" y="'+y+'" width="'+wo.toFixed(1)+'" height="10" rx="2" fill="'+AMBER+'" opacity=".5"/>':'')
      + '<text x="'+(W-R+4)+'" y="'+(y+9)+'" fill="#C6CCD6" font-size="8.5" font-family="Consolas,monospace">'+r.complete+'/'+r.total+'</text>';
  });
  document.getElementById("bars").innerHTML = out;
  document.getElementById("stagelg").textContent = rows.length + " stages";
})();

// adjustments
(function(){
  const a = DATA.adjustments;
  const W=520,H=96,B=16,T=8,L=6,R=6;
  const max = Math.max(...a.map(x=>Math.abs(x.amount)), 1);
  const slot = (W-L-R)/a.length, bw = slot-8;
  const mid = T + (H-T-B)/2;
  let out = '<line x1="'+L+'" y1="'+mid.toFixed(1)+'" x2="'+(W-R)+'" y2="'+mid.toFixed(1)+'" stroke="rgba(255,255,255,.12)" stroke-dasharray="2 2"/>';
  a.forEach((x,i)=>{
    const cx = L + i*slot + 4;
    const h = Math.abs(x.amount)/max*((H-T-B)/2);
    const neg = x.amount < 0;
    const y = neg ? mid : mid - h;
    out += '<rect x="'+cx.toFixed(1)+'" y="'+y.toFixed(1)+'" width="'+bw.toFixed(1)+'" height="'+Math.max(h,1).toFixed(1)+'" rx="2" fill="'+(neg?CORAL:PURPLE)+'" opacity=".85"/>'
      + '<text x="'+(cx+bw/2).toFixed(1)+'" y="'+(neg? y+h+9 : y-3).toFixed(1)+'" fill="#A8AEB8" font-size="6.5" text-anchor="middle" font-family="Consolas,monospace">'
      + x.id.replace("ADJ-","").replace(/-2026-03/,"")+'</text>';
  });
  document.getElementById("adjsvg").innerHTML = out;
})();

document.getElementById("adjrows").innerHTML = DATA.adjustments.map(a=>
  '<tr><td class="l">'+a.id.replace("ADJ-","")+(a.reversal_of?' <span style="color:#7C838E">rev</span>':'')+'</td>'
  + '<td class="l" style="font-family:Consolas,monospace">'+(a.instrument||"").slice(-10)+'</td>'
  + '<td class="'+((a.amount||0)>=0?"pos":"neg")+'">'+money(a.amount)+'</td>'
  + '<td class="l" style="color:#7C838E">'+a.approved+'</td></tr>').join("");

const pass = DATA.gates.filter(g=>g.status==="PASS").length;
document.getElementById("gatecount").textContent = "\u00b7 " + pass + " of " + DATA.gates.length + " passed";
document.getElementById("gates").innerHTML = DATA.gates.map(g=>
  '<div class="gate"><span class="st '+g.status+'">'+g.status+'</span><span title="'+g.gate+'">'+g.gate+'</span>'
  + '<span class="gd">'+g.detail+'</span></div>').join("");

document.getElementById("foot").textContent =
  "generated " + DATA.generated + " from workspace.registry_close and registry_fx \u00b7 "
  + tasks.length + " tasks in " + period + " \u00b7 intercompany positions and FX books are calibration";
</script>
</body>
</html>
"""


if __name__ == "__main__":
    q = connect()
    payload = build(q)
    OUT.write_text(PAGE.replace("__DATA__", json.dumps(payload, ensure_ascii=False)),
                   encoding="utf-8")
    period = payload["periods"][-1]
    tasks = [t for t in payload["tasks"] if t["period"] == period]
    print(json.dumps({
        "stages": len(payload["stages"]),
        "tasks": len(tasks),
        "complete": sum(1 for t in tasks if t["status"] == "COMPLETE"),
        "adjustments": len(payload["adjustments"]),
        "planned_points": len(payload["planned"]),
        "gates": len(payload["gates"]),
    }, indent=2))
    print("wrote", OUT, OUT.stat().st_size, "bytes")
