const fs = require("fs");
const path = require("path");
const html = fs.readFileSync(path.join(__dirname, "prototype.html"), "utf8");
const js = html.match(/<script>([\s\S]*)<\/script>/)[1];

const els = new Map();
function el(id){ return { id, innerHTML:"", textContent:"", value:"", dataset:{}, style:{}, classList:{add(){},remove(){},toggle(){}}, onclick:null, onchange:null, oninput:null, focus(){}, setSelectionRange(){}, appendChild(){}, querySelector(){return null;}, querySelectorAll(){return [];}, addEventListener(){} }; }
global.document = {
  getElementById(id){ if(!els.has(id)) els.set(id, el(id)); return els.get(id); },
  querySelectorAll(){ return []; },
  querySelector(){ return null; },
  addEventListener(){},
  body: el("body"), documentElement:{style:{setProperty(){}}},
};
global.window = { matchMedia: () => ({ matches: true }), scrollY: 0, scrollTo(){} };

const driver = `
const out = [];
const view = () => document.getElementById("view").innerHTML;
let v = view();
for (const k of ["river","close","ledger","explorer","atlas","evidence"]) out.push([k, v.includes('id="sec-' + k + '"') ? "rendered" : "MISSING"]);
out.push(["river carries dollars", /\\$[0-9,]{4,}/.test(v)]);
out.push(["fact gates on page", /PASS/.test(v)]);
const sysName = F.bySystem[0].sys;
state.drill = { sys: sysName }; render(); let v2 = view();
const sysRows = (v2.match(/tr class="clk"/g) || []).length;
out.push(["drill level 1 (system)", sysRows + " event rows"]);
const evtId = F.byEvent.find(f => f.nMar > 5).id;
state.drill = { sys: sysName, evt: evtId }; render(); let v3 = view();
out.push(["drill level 2 (event)", v3.includes("Posting rule") ? "posting rule + journal preview" : "MISSING"]);
const smp = (F.samples[evtId] || [])[0];
state.drill = { sys: sysName, evt: evtId, event: smp.event }; render(); let v4 = view();
const lineRows = (v4.match(/td class="mono (DR|CR)"/g) || []).length;
out.push(["drill level 3 (journal)", lineRows + " journal lines, " + (v4.includes("Dr = Cr") ? "balanced" : "BREAK")]);
state.drill = {}; state.prd = "PRD-05"; state.sel = "EVT-0111"; render(); let v5 = view();
out.push(["ledger money chips", (v5.match(/class="amt"/g) || []).length]);
out.push(["evidence shows chain + journal", v5.includes("Evidence chain") && v5.includes("fact_journal_line") || v5.includes("gates pass")]);
console.log(JSON.stringify(out, null, 1));
console.log("view bytes:", v.length, v2.length, v3.length, v4.length, v5.length);
`;

try {
  eval(js + "\n" + driver);
} catch (e) {
  console.log("DRILL TEST FAILED:", e.message);
  console.log(e.stack.split("\n").slice(0, 6).join("\n"));
  process.exit(1);
}
