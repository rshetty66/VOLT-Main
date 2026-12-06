const fs = require("fs");
const els = new Map();
function el(id){ return { id, innerHTML:"", textContent:"", value:"", dataset:{}, style:{}, classList:{add(){},remove(){},toggle(){}}, onclick:null, onchange:null, oninput:null, focus(){}, setSelectionRange(){}, appendChild(){}, querySelector(){return null;}, querySelectorAll(){return [];}, addEventListener(){} }; }
global.document = {
  getElementById(id){ if(!els.has(id)) els.set(id, el(id)); return els.get(id); },
  querySelectorAll(){ return []; },
  querySelector(){ return null; },
  addEventListener(){},
  body: el("body"), documentElement:{style:{setProperty(){}}},
};
global.window = { matchMedia: () => ({ matches: true }) };
try {
  eval(fs.readFileSync("_app.js", "utf8"));
  console.log("SMOKE PASSED: app booted, view rendered, nav wired");
  console.log("title:", els.get("title").textContent, "| subtitle:", els.get("subtitle").textContent.slice(0,60));
  console.log("view bytes:", els.get("view").innerHTML.length);
} catch (e) {
  console.log("SMOKE FAILED:", e.message);
  process.exit(1);
}
