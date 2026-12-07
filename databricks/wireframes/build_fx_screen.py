"""Build fx-reconciliation.html - the Controller's FX reconciliation screen.

Reads workspace.registry_fx.v_fx_reconciliation. Everything on the page is a
figure from that view: certified functional balance, VOLT's expected translated
amount, the consolidation actual, the explained difference, the unexplained
residual, and the rate version behind each.

    DATABRICKS_CONFIG_PROFILE=my-profile python build_fx_screen.py
"""
import json
import pathlib
import time

from databricks.sdk import WorkspaceClient
from databricks.sdk.service.sql import StatementState

PROFILE = "dbc-9e390eae-b448"
WAREHOUSE = "ca6aaf8c361c1ea6"
OUT = pathlib.Path(__file__).with_name("fx-reconciliation.html")

ENTITY_SQL = """
SELECT v.period_name, v.legal_entity_id, v.legal_entity_code, v.currency,
       count(*) AS lines,
       round(sum(v.functional_amount), 0) AS functional,
       round(sum(v.volt_expected), 0) AS expected,
       round(sum(v.consolidation_actual), 0) AS actual,
       round(sum(v.difference), 0) AS diff_amount,
       round(sum(v.explained_rate_version), 0) AS explained,
       round(sum(v.unexplained_residual), 0) AS residual,
       max(v.consolidation_rate_version) AS rate_version,
       max(v.volt_rate) AS volt_rate,
       max(v.consolidation_rate) AS consol_rate
FROM workspace.registry_fx.v_fx_reconciliation v
GROUP BY 1,2,3,4
ORDER BY abs(diff_amount) DESC, 3, 1
"""

ACCOUNT_SQL = """
SELECT period_name, legal_entity_id, account_code, fs_line, rate_basis, is_cta,
       round(functional_amount, 0) AS functional,
       volt_rate, volt_expected, consolidation_actual,
       difference, explained_rate_version, unexplained_residual, consolidation_rate_version
FROM workspace.registry_fx.v_fx_reconciliation
WHERE abs(difference) > 1 OR is_cta
ORDER BY abs(difference) DESC
LIMIT 400
"""

GATE_SQL = "SELECT gate, status, detail FROM workspace.registry_fx.ops_fx_gate_results ORDER BY gate"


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


def build(q):
    entities = [
        {
            "period": r[0], "entity_id": int(r[1]), "entity": r[2], "currency": r[3],
            "lines": int(r[4]), "functional": f(r[5]), "expected": f(r[6]),
            "actual": f(r[7]), "difference": f(r[8]), "explained": f(r[9]),
            "residual": f(r[10]), "rate_version": r[11],
            "volt_rate": f(r[12]), "consol_rate": f(r[13]),
        }
        for r in q(ENTITY_SQL)
    ]
    accounts = [
        {
            "period": r[0], "entity_id": int(r[1]), "account": r[2], "fs_line": r[3],
            "basis": r[4], "is_cta": str(r[5]).lower() == "true",
            "functional": f(r[6]), "volt_rate": f(r[7]), "expected": f(r[8]),
            "actual": f(r[9]), "difference": f(r[10]), "explained": f(r[11]),
            "residual": f(r[12]), "consol_version": r[13],
        }
        for r in q(ACCOUNT_SQL)
    ]
    # at entity grain the components are rounded independently, so the residual
    # is stated as the remainder rather than the sum of rounded line residuals;
    # difference = explained + residual must hold on screen as it does line by line
    for e2 in entities:
        e2["residual"] = round(e2["difference"] - e2["explained"], 2)

    gates = [{"gate": r[0], "status": r[1], "detail": r[2]} for r in q(GATE_SQL)]

    return {
        "entities": entities, "accounts": accounts, "gates": gates,
        "currencies": sorted({e["currency"] for e in entities}),
        "periods": sorted({e["period"] for e in entities}),
        "generated": time.strftime("%Y-%m-%d %H:%M"),
    }


PAGE = r"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>VOLT - FX reconciliation</title>
<style>
:root{--bg:#060609;--ink:#F2F4F8;--ink2:#A8AEB8;--ink3:#7C838E;
--pos:#7FA6FF;--neg:#E0705A;--warn:#E8C068;--mono:"JetBrains Mono",Consolas,ui-monospace,monospace;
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
.pill{border:1px solid rgba(255,255,255,.35);border-radius:20px;padding:3px 10px;font-size:10px;color:#fff;text-decoration:none}
.filters{display:flex;gap:6px;align-items:center;padding:7px 16px;flex-wrap:wrap}
.chip{border:1px solid rgba(255,255,255,.14);border-radius:20px;background:rgba(255,255,255,.04);
color:#B9C0CB;font:10.5px var(--ui);padding:2px 9px;cursor:pointer}
.chip:hover{border-color:rgba(255,255,255,.32);color:#fff}
.chip.on{background:rgba(240,72,47,.18);border-color:rgba(240,72,47,.7);color:#fff}
.flab{font:800 8.5px var(--mono);letter-spacing:.1em;color:#6E7684;margin-right:2px}
.wrap{max-width:1560px;margin:0 auto;padding:14px 16px 50px}
h1{font-size:15px;margin:0 0 2px}
.sub{color:var(--ink2);font-size:11.5px;margin:0 0 13px;max-width:1000px}
.kpis{display:grid;grid-template-columns:repeat(6,1fr);gap:8px;margin-bottom:16px}
.kpi{border:1px solid rgba(255,255,255,.075);border-radius:10px;padding:7px 10px;
background:linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.012))}
.kpi .k{font:9px var(--mono);letter-spacing:.07em;color:var(--ink3)}
.kpi .v{font:600 17px var(--mono);margin-top:2px}
.kpi .n{font-size:9.5px;color:var(--ink3)}
h2{font:600 11px var(--mono);letter-spacing:.09em;color:#C09344;text-transform:uppercase;margin:18px 0 8px}
table{width:100%;border-collapse:collapse;font-size:11px}
th{font:800 8.5px var(--mono);letter-spacing:.07em;color:#7C838E;text-align:right;padding:4px 6px;
border-bottom:1px solid rgba(255,255,255,.12);white-space:nowrap}
th:first-child,td:first-child,th.l,td.l{text-align:left}
td{padding:4px 6px;border-bottom:1px solid rgba(255,255,255,.05);text-align:right;white-space:nowrap}
tr.ent{cursor:pointer}
tr.ent:hover td{background:rgba(255,255,255,.05)}
tr.kid td{background:rgba(255,255,255,.02);font-size:10px;color:#B9C0CB}
.pos{color:var(--pos)}.neg{color:var(--neg)}.warn{color:var(--warn)}
.tag{display:inline-block;border-radius:20px;padding:1px 7px;font:9px var(--mono);border:1px solid rgba(255,255,255,.18);color:#B9C0CB}
.tag.v{color:#E8C068;border-color:rgba(232,192,104,.55);background:rgba(232,192,104,.10)}
.tag.g{color:#7FA6FF;border-color:rgba(127,166,255,.45);background:rgba(127,166,255,.10)}
.gates{display:grid;grid-template-columns:1fr 1fr;gap:5px}
.gate{display:flex;gap:8px;align-items:baseline;border:1px solid rgba(255,255,255,.07);
border-radius:8px;padding:5px 9px;background:rgba(255,255,255,.025);font-size:10.5px}
.gate .st{font:800 8.5px var(--mono);padding:1px 5px;border-radius:3px;flex:none}
.gate .st.PASS{background:rgba(127,166,255,.18);color:#B9CCFF}
.gate .st.FAIL{background:rgba(224,112,90,.2);color:#FF9E86}
.gate .gd{color:#8A9099;margin-left:auto;font-family:var(--mono);font-size:9px}
.charts{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.card{border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:8px 10px 5px;
background:rgba(255,255,255,.03);min-width:0;display:flex;flex-direction:column}
.card h3{font:800 9px var(--mono);letter-spacing:.09em;color:#7C838E;margin:0 0 2px;
display:flex;gap:8px;align-items:baseline}
.card h3 .lg{margin-left:auto;font-weight:400;letter-spacing:0;color:#5C6472;font-size:9px}
.legend{display:flex;gap:12px;font-size:9px;color:#8A9099;margin-top:auto;padding-top:2px}
.legend i{display:inline-block;width:8px;height:3px;border-radius:2px;margin-right:4px;vertical-align:middle}
.note{color:var(--ink3);font-size:10px;margin-top:8px;line-height:1.5;max-width:1050px}
.foot{color:var(--ink3);font:9.5px var(--mono);margin-top:18px}
</style>
</head>
<body>
<div class="chrome">
  <div class="top">
    <div class="mk">V</div>
    <div class="brand">VOLT &middot; FX reconciliation</div>
    <span class="pill">Controller view &middot; functional to presentation</span>
    <div class="sp"></div>
    <a class="pill" href="fim-lineage.html">lineage canvas</a>
    <a class="pill" href="product-line-view.html">product view</a>
  </div>
  <div class="filters" id="filters"></div>
</div>
<div class="wrap">
  <h1>Expected translation against the consolidation actual, with the difference attributed</h1>
  <p class="sub">VOLT translates each entity's certified functional balance into CAD independently. Consolidation produces the official result. The difference is split into what a rate version explains and what nobody has accounted for yet.</p>
  <div class="kpis" id="kpis"></div>

  <h2>Where the difference sits</h2>
  <div class="charts">
    <div class="card">
      <h3>RATE VERSIONS<span class="lg">TREASURY-V1 against CONSOL-V2</span></h3>
      <svg id="ratechart" viewBox="0 0 470 226" style="width:100%;height:212px"></svg>
      <div class="legend"><span><i style="background:#7FA6FF"></i>rate VOLT applied</span>
        <span><i style="background:#E0705A"></i>rate consolidation applied</span></div>
    </div>
    <div class="card">
      <h3>DIFFERENCE BY CURRENCY<span class="lg">attributed</span></h3>
      <svg id="diffchart" viewBox="0 0 470 226" style="width:100%;height:212px"></svg>
      <div class="legend"><span><i style="background:#7FA6FF"></i>explained by the rate version</span>
        <span><i style="background:#E8C068"></i>residual</span></div>
    </div>
    <div class="card">
      <h3>TRANSLATION POPULATION<span class="lg">square-root scale</span></h3>
      <svg id="expchart" viewBox="0 0 470 226" style="width:100%;height:212px"></svg>
      <div class="legend"><span><i style="background:#8C4DD6"></i>functional exposure by currency</span></div>
    </div>
    <div class="card">
      <h3>RATE EFFECT AGAINST EXPOSURE<span class="lg">money at stake</span></h3>
      <svg id="scatter" viewBox="0 0 470 226" style="width:100%;height:212px"></svg>
      <div class="legend"><span><i style="background:#E0705A"></i>difference against translated size</span></div>
    </div>
  </div>

  <h2>By entity and currency</h2>
  <table id="etable"><thead><tr>
    <th class="l">Entity</th><th class="l">Period</th><th class="l">CCY</th>
    <th>Functional</th><th>VOLT expected</th><th>Consolidation</th>
    <th>Difference</th><th>Explained</th><th>Residual</th><th class="l">Rate version</th>
  </tr></thead><tbody></tbody></table>
  <div class="note">Click a row to see the accounts behind it. Rows where the rate version agrees should carry a nil residual: that is the control, and it is tested as a gate rather than asserted here.</div>

  <h2>Lines with a difference, or a translation reserve</h2>
  <table id="atable"><thead><tr>
    <th class="l">Account</th><th class="l">Statement line</th><th class="l">Basis</th>
    <th>Functional</th><th>VOLT rate</th><th>Expected</th><th>Consolidation</th>
    <th>Difference</th><th>Explained</th><th>Residual</th>
  </tr></thead><tbody></tbody></table>

  <h2>Gates this build passed</h2>
  <div class="gates" id="gates"></div>

  <div class="foot" id="foot"></div>
</div>
<script>
const DATA = __DATA__;
const money = v => (v<0?"-":"") + "$" + Math.abs(Math.round(v)).toLocaleString();
const sgn = v => v>0 ? "pos" : (v<0 ? "neg" : "");

const E = DATA.entities;
const sum = k => E.reduce((t,e)=>t+e[k],0);
const totalDiff = sum("difference"), totalExpl = sum("explained"), totalRes = sum("residual");
const withVersion = E.filter(e=>e.rate_version).length;

document.getElementById("kpis").innerHTML = [
  ["ENTITIES", E.length, DATA.currencies.length + " currencies"],
  ["VOLT EXPECTED", money(sum("expected")), "translated to CAD"],
  ["CONSOLIDATION", money(sum("actual")), "imported extract"],
  ["DIFFERENCE", money(totalDiff), totalDiff? "needs a story":"none"],
  ["EXPLAINED", money(totalExpl), "rate version"],
  ["RESIDUAL", money(totalRes), "unaccounted"],
].map(k=>'<div class="kpi"><div class="k">'+k[0]+'</div><div class="v '+(k[0]==="RESIDUAL"&&Math.abs(totalRes)>1?"warn":"")+'">'+k[1]+'</div><div class="n">'+k[2]+'</div></div>').join("");

// ---- charts ------------------------------------------------------------
const C = {volt:"#7FA6FF", consol:"#E0705A", expl:"#7FA6FF", res:"#E8C068",
           exp:"#8C4DD6", axis:"rgba(255,255,255,.12)", tile:"#7C838E"};

const CUR = DATA.currencies.map(c=>{
  const rows = E.filter(e=>e.currency === c);
  const ref = rows.find(e=>e.volt_rate && e.consol_rate) || rows[0];
  return {
    ccy: c,
    functional: rows.reduce((t,e)=>t+e.functional, 0),
    expected:   rows.reduce((t,e)=>t+e.expected, 0),
    actual:     rows.reduce((t,e)=>t+e.actual, 0),
    diff:       rows.reduce((t,e)=>t+e.difference, 0),
    explained:  rows.reduce((t,e)=>t+e.explained, 0),
    residual:   rows.reduce((t,e)=>t+e.residual, 0),
    volt: ref.volt_rate, consol: ref.consol_rate,
  };
}).filter(c=>c.volt && c.consol);

// rate versions: a lollipop per currency, gap in basis points
(function(){
  const rows = [...CUR].sort((a,b)=>Math.abs((b.consol-b.volt)/b.volt)-Math.abs((a.consol-a.volt)/a.volt));
  const W=470,H=226,L=32,R=112,T=8,B=14;
  const lo = Math.min(...rows.map(r=>Math.min(r.volt,r.consol)));
  const hi = Math.max(...rows.map(r=>Math.max(r.volt,r.consol)));
  const pad = (hi-lo)*0.10 || 0.01;
  const x = v => L + ((v-(lo-pad))/((hi+pad)-(lo-pad)))*(W-L-R);
  const rowH = (H-T-B)/Math.max(rows.length,1);
  let out = "";
  rows.forEach((r,i)=>{
    const y = T + i*rowH + rowH/2;
    const bps = (r.consol - r.volt)/r.volt*10000;
    out += '<line x1="'+x(r.volt).toFixed(1)+'" y1="'+y.toFixed(1)+'" x2="'+x(r.consol).toFixed(1)
      + '" y2="'+y.toFixed(1)+'" stroke="rgba(255,255,255,.22)"/>'
      + '<circle cx="'+x(r.volt).toFixed(1)+'" cy="'+y.toFixed(1)+'" r="2.6" fill="'+C.volt+'"/>'
      + '<circle cx="'+x(r.consol).toFixed(1)+'" cy="'+y.toFixed(1)+'" r="2.6" fill="'+C.consol+'"/>'
      + '<text x="'+(L-5)+'" y="'+(y+3).toFixed(1)+'" fill="#8A9099" font-size="7.5" text-anchor="end" font-family="Consolas,monospace">'+r.ccy+'</text>'
      + '<text x="'+(W-R+4)+'" y="'+(y+3).toFixed(1)+'" fill="#C6CCD6" font-size="7.5" font-family="Consolas,monospace">'
      + (bps>0?"+":"")+bps.toFixed(0)+'bp</text>'
      + '<text x="'+(W-R+40)+'" y="'+(y+3).toFixed(1)+'" fill="#5C6472" font-size="7" font-family="Consolas,monospace">'
      + r.volt.toFixed(3)+'/'+r.consol.toFixed(3)+'</text>';
  });
  document.getElementById("ratechart").innerHTML = out;
})();

// difference by currency, split into explained and residual
(function(){
  const rows = [...CUR].sort((a,b)=>Math.abs(b.diff)-Math.abs(a.diff));
  const W=470,H=226,L=38,R=64,T=8,B=14;
  const max = Math.max(...rows.map(r=>Math.max(Math.abs(r.diff),
    Math.abs(r.explained)+Math.abs(r.residual))), 1);
  const rowH = (H-T-B)/Math.max(rows.length,1);
  const bh = Math.min(rowH-5, 12);
  const zero = L + (W-L-R)/2;
  const sc = ((W-L-R)/2)/max;
  let out = '<line x1="'+zero.toFixed(1)+'" y1="'+T+'" x2="'+zero.toFixed(1)+'" y2="'+(H-B)
    + '" stroke="'+C.axis+'"/>';
  rows.forEach((r,i)=>{
    const y = T + i*rowH + (rowH-bh)/2;
    const eW = r.explained*sc, rW = r.residual*sc;
    const eX = eW >= 0 ? zero : zero + eW;
    out += '<rect x="'+eX.toFixed(1)+'" y="'+y.toFixed(1)+'" width="'+Math.max(Math.abs(eW),0.8).toFixed(1)
      + '" height="'+bh+'" rx="1.5" fill="'+C.expl+'"/>';
    if (Math.abs(rW) > 0.4){
      const rX = (eW>=0 ? zero+eW : zero+eW+rW);
      out += '<rect x="'+rX.toFixed(1)+'" y="'+y.toFixed(1)+'" width="'+Math.abs(rW).toFixed(1)
        + '" height="'+bh+'" rx="1.5" fill="'+C.res+'"/>';
    }
    out += '<text x="'+(L-5)+'" y="'+(y+bh-2).toFixed(1)+'" fill="#8A9099" font-size="7.5" text-anchor="end" font-family="Consolas,monospace">'+r.ccy+'</text>'
      + '<text x="'+(W-R+4)+'" y="'+(y+bh-2).toFixed(1)+'" fill="#C6CCD6" font-size="7.5" font-family="Consolas,monospace">'
      + (r.diff<0?"-":"")+'$'+Math.abs(Math.round(r.diff)).toLocaleString()+'</text>';
  });
  document.getElementById("diffchart").innerHTML = out;
})();

// population: functional exposure by currency, square-root so the small books stay visible
(function(){
  const rows = [...CUR].sort((a,b)=>b.functional-a.functional);
  const W=470,H=226,L=36,R=76,T=8,B=14;
  const max = Math.sqrt(Math.max(...rows.map(r=>Math.abs(r.functional)), 1));
  const rowH = (H-T-B)/Math.max(rows.length,1);
  const bh = Math.min(rowH-5, 12);
  let out = "";
  rows.forEach((r,i)=>{
    const y = T + i*rowH + (rowH-bh)/2;
    const w = (Math.sqrt(Math.abs(r.functional))/max)*(W-L-R);
    out += '<text x="'+(L-5)+'" y="'+(y+bh-2).toFixed(1)+'" fill="#8A9099" font-size="7.5" text-anchor="end" font-family="Consolas,monospace">'+r.ccy+'</text>'
      + '<rect x="'+L+'" y="'+y.toFixed(1)+'" width="'+Math.max(w,0.8).toFixed(1)+'" height="'+bh+'" rx="2" fill="'+C.exp+'" opacity=".78"/>'
      + '<text x="'+(L+w+5).toFixed(1)+'" y="'+(y+bh-2).toFixed(1)+'" fill="#C6CCD6" font-size="7.5" font-family="Consolas,monospace">'
      + (r.functional<0?"-":"")+'$'+Math.abs(Math.round(r.functional)).toLocaleString()+'</text>';
  });
  document.getElementById("expchart").innerHTML = out;
})();

// rate effect against exposure: where the money at stake actually sits
(function(){
  const rows = CUR;
  const W=470,H=226,L=44,R=14,T=10,B=26;
  const maxX = Math.sqrt(Math.max(...rows.map(r=>Math.abs(r.functional)), 1));
  const minD = Math.min(...rows.map(r=>r.diff), 0);
  const maxD = Math.max(...rows.map(r=>r.diff), 0);
  const x = v => L + (Math.sqrt(Math.abs(v))/maxX)*(W-L-R);
  const y = v => (H-B) - ((v-minD)/((maxD-minD)||1))*(H-B-T);
  let out = '<line x1="'+L+'" y1="'+y(0).toFixed(1)+'" x2="'+(W-R)+'" y2="'+y(0).toFixed(1)
    + '" stroke="'+C.axis+'" stroke-dasharray="2 2"/>'
    + '<text x="'+(L-5)+'" y="'+y(0).toFixed(1)+'" fill="#5C6472" font-size="7" text-anchor="end" font-family="Consolas,monospace">0</text>'
    + '<text x="'+(W-R)+'" y="'+(H-10)+'" fill="#5C6472" font-size="7" text-anchor="end">translated size, sqrt</text>';
  rows.forEach(r=>{
    const cx = x(r.functional), cy = y(r.diff);
    out += '<circle cx="'+cx.toFixed(1)+'" cy="'+cy.toFixed(1)+'" r="3.4" fill="'+C.consol+'" opacity=".9"/>'
      + '<text x="'+(cx+5).toFixed(1)+'" y="'+(cy+2.6).toFixed(1)+'" fill="#8A9099" font-size="7" font-family="Consolas,monospace">'+r.ccy+'</text>';
  });
  document.getElementById("scatter").innerHTML = out;
})();

let filter = {ccy:null};
function renderFilters(){
  const f = document.getElementById("filters");
  f.innerHTML = '<span class="flab">CURRENCY</span>'
    + '<button class="chip'+(filter.ccy?"":" on")+'" data-c="">All</button>'
    + DATA.currencies.map(c=>'<button class="chip'+(filter.ccy===c?" on":"")+'" data-c="'+c+'">'+c+'</button>').join("");
  f.querySelectorAll(".chip").forEach(b=>{
    b.onclick = ()=>{ filter.ccy = b.dataset.c || null; renderFilters(); drawTable(); };
  });
}

function drawTable(){
  const rows = E.filter(e=> !filter.ccy || e.currency === filter.ccy);
  const tb = document.querySelector("#etable tbody");
  tb.innerHTML = rows.map((e,i)=>{
    const key = e.period+"|"+e.entity_id;
    const kids = DATA.accounts.filter(a=>a.period===e.period && a.entity_id===e.entity_id);
    const kidRows = kids.map(a=>'<tr class="kid" data-parent="'+key+'"><td class="l" style="padding-left:22px">'
      + a.account+'</td><td class="l">'+(a.fs_line||"")+'</td><td class="l">'+a.basis+'</td>'
      + '<td>'+money(a.functional)+'</td><td>'+a.volt_rate.toFixed(4)+'</td>'
      + '<td>'+money(a.expected)+'</td><td>'+money(a.actual)+'</td>'
      + '<td class="'+sgn(a.difference)+'">'+money(a.difference)+'</td>'
      + '<td>'+money(a.explained)+'</td><td>'+money(a.residual)+'</td></tr>').join("");
    return '<tr class="ent" data-key="'+key+'">'
      + '<td class="l">'+e.entity+'</td><td class="l">'+e.period+'</td><td class="l">'+e.currency+'</td>'
      + '<td>'+money(e.functional)+'</td><td>'+money(e.expected)+'</td><td>'+money(e.actual)+'</td>'
      + '<td class="'+sgn(e.difference)+'">'+money(e.difference)+'</td>'
      + '<td>'+money(e.explained)+'</td><td class="'+(Math.abs(e.residual)>1?"warn":"")+'">'+money(e.residual)+'</td>'
      + '<td class="l">'+(e.rate_version
          ? '<span class="tag v">'+e.rate_version+'</span>'
          : '<span class="tag g">same version</span>')+'</td></tr>'
      + kidRows.split("</tr>").filter(Boolean).map(r=>r+"</tr>").join("").replace(/<tr class="kid"/g,'<tr class="kid" style="display:none"');
  }).join("");
  tb.querySelectorAll("tr.ent").forEach(tr=>{
    tr.onclick = ()=>{
      const key = tr.dataset.key;
      tb.querySelectorAll('tr.kid[data-parent="'+key+'"]').forEach(k=>{
        k.style.display = k.style.display === "none" ? "" : "none";
      });
    };
  });
}

document.querySelector("#atable tbody").innerHTML = DATA.accounts.map(a=>{
  return '<tr><td class="l">'+a.account+'</td><td class="l">'+(a.fs_line||"")+'</td>'
    + '<td class="l">'+a.basis+(a.is_cta?' · CTA':'')+'</td>'
    + '<td>'+money(a.functional)+'</td><td>'+a.volt_rate.toFixed(4)+'</td>'
    + '<td>'+money(a.expected)+'</td><td>'+money(a.actual)+'</td>'
    + '<td class="'+sgn(a.difference)+'">'+money(a.difference)+'</td>'
    + '<td>'+money(a.explained)+'</td><td>'+money(a.residual)+'</td></tr>';
}).join("");

document.getElementById("gates").innerHTML = DATA.gates.map(g=>
  '<div class="gate"><span class="st '+g.status+'">'+g.status+'</span>'
  + '<span>'+g.gate+'</span><span class="gd">'+g.detail+'</span></div>').join("");

document.getElementById("foot").textContent =
  "generated " + DATA.generated + " from workspace.registry_fx.v_fx_reconciliation · "
  + E.length + " entity-periods · " + DATA.accounts.length + " lines with a difference or a CTA · "
  + "foreign books and rates are calibration, the consolidation extract is an import fixture";

renderFilters(); drawTable();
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
        "entities": len(payload["entities"]),
        "accounts": len(payload["accounts"]),
        "currencies": len(payload["currencies"]),
        "gates": len(payload["gates"]),
        "difference": round(sum(e["difference"] for e in payload["entities"]), 2),
        "explained": round(sum(e["explained"] for e in payload["entities"]), 2),
        "residual": round(sum(e["residual"] for e in payload["entities"]), 2),
    }, indent=2))
    print("wrote", OUT, OUT.stat().st_size, "bytes")
