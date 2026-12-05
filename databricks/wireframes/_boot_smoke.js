'use strict';
/* Minimal DOM stub so the wireframe's boot path runs end-to-end in Node:
   metrics, chrome, LOB pills, product select, spine SVG, events panel,
   async dossier, command index. Catches runtime TypeErrors, not visuals. */
const elements = new Map();
function makeEl(id){
  const children = new Map();
  return {
    id,
    innerHTML: '',
    textContent: '',
    value: '',
    className: '',
    disabled: false,
    dataset: {},
    style: { setProperty(){}, },
    classList: { add(){}, remove(){}, contains(){ return true; }, toggle(){} },
    addEventListener(){},
    removeEventListener(){},
    querySelector(sel){ if (!children.has(sel)) children.set(sel, makeEl(id + sel)); return children.get(sel); },
    querySelectorAll(){ return []; },
    focus(){},
    appendChild(){},
  };
}
global.document = {
  getElementById(id){ if (!elements.has(id)) elements.set(id, makeEl(id)); return elements.get(id); },
  querySelectorAll(){ return []; },
  querySelector(){ return null; },
  addEventListener(){},
  documentElement: { style: { setProperty(){} } },
  body: makeEl('body'),
};
Object.defineProperty(global, 'navigator', { value: { platform: 'Win32' }, configurable: true });
global.location = { search: '' };
global.fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve(SAMPLE_PIPELINE_RUN) });
const SAMPLE_PIPELINE_RUN = {
  runId: 'run-TEST',
  startedAt: new Date().toISOString(),
  finishedAt: new Date().toISOString(),
  catalog: 'finance_lab', schema: 'registry', events: 394,
  perStage: { 'STG-01': 11, 'STG-02': 13, 'STG-03': 32, 'STG-04': 28, 'STG-05': 161, 'STG-06': 32, 'STG-07': 55, 'STG-08': 15, 'STG-09': 43, 'STG-10': 4 },
  checks: [
    { kind: 'rows', name: 'evt_event_catalogue', passed: true, detail: '394 rows' },
    { kind: 'fk', name: 'evt_event_catalogue.prd_id -> prd_product_master', passed: true, detail: '0 orphan rows' },
    { kind: 'rows', name: 'fpr_finance_taxonomy', passed: true, detail: '152 rows' },
  ],
  passed: 3, failed: [],
};
let timeouts = [];
global.setTimeout = (fn) => { timeouts.push(fn); return timeouts.length; };

const fs = require('fs');
const path = require('path');
const dir = path.dirname(process.argv[1]);
const html = fs.readFileSync(path.join(dir, 'lifecycle-metro-map.html'), 'utf8');
const script = html.split('<script>')[1].split('</script>')[0];

/* The wireframe script plus a live-read harness, run in one scope: the harness
   rebuilds a registry from simulated Unity Catalog result rows (the exact
   snake_case columns the SQL Statement Execution API returns) and boots it. */
const harness = `
;(function liveTest(){
  const assert = (cond, msg) => { if (!cond) { console.error('FAIL:', msg); process.exit(1); } };
  const cols = (sql) => sql.slice(sql.indexOf('SELECT') + 6, sql.indexOf(' FROM ')).split(',').map(c => c.trim().split(' AS ')[1] || c.trim());
  const qs = liveQueries('finance_lab', 'registry');
  const src = {
    stages: SNAPSHOT.stages, lines: SNAPSHOT.lines, events: SNAPSHOT.events,
    keyMatrix: SNAPSHOT.keyMatrix,
    coaStructure: SNAPSHOT.coa.structure, coaSourceMap: SNAPSHOT.coa.sourceMap, coaRules: null,
    counts: SNAPSHOT.counts,
  };
  /* coaRules rows: reconstruct the raw UC row shape from the snapshot's map */
  const ruleRows = Object.entries(SNAPSHOT.coa.rules).map(([profile, vals]) => ({
    account_profile: profile,
    legal_entity: vals[0], natural_account: vals[1], product: vals[2], business_unit_lob: vals[3],
    cost_centre: vals[4], project_programme: vals[5], intercompany_partner: vals[6],
    geography: vals[7], customer_counterparty_segment: vals[8], legend: SNAPSHOT.coa.ruleLegend,
  }));
  const ruleCols = cols(qs.coaRules);
  const raw = {
    stages: objectsOf(cols(qs.stages), src.stages.map(s => [s.id, s.name])),
    lines: objectsOf(cols(qs.lines), src.lines.map(p => [p.id, p.name, p.lobId, p.lob, p.events])),
    events: objectsOf(cols(qs.events), src.events.map(e => [
      e.evtId, e.prdId, e.lobId, e.stgId, e.arcId, e.fprId, e.l3Id, e.title, e.accountingEvent, e.initiator,
      e.balanceSheetClass, e.ifrsEntry, e.usGaapEntry, e.ifrsRef, e.usGaapRef,
      { Material: 'Yes', Minor: 'Minor', Same: 'No' }[e.gaapDifference], e.differenceNote,
      ...e.l1ToL6Path,
      e.posting.debitAccount, e.posting.debitAccountName, e.posting.creditAccount, e.posting.creditAccountName,
      e.posting.debitCoa, e.posting.creditCoa,
      e.consumption.gl ? 'Y' : 'N', e.consumption.consol ? 'Y' : 'N', e.consumption.stat ? 'Y' : 'N', e.consumption.mgt ? 'Y' : 'N',
      e.consumption.reg ? 'Y' : 'N', e.consumption.fpa ? 'Y' : 'N', e.consumption.analytics ? 'Y' : 'N', e.consumption.ops ? 'Y' : 'N',
      e.regReports, e.systemLineage.temenos, e.systemLineage.sapFpsl, e.systemLineage.tsys, e.systemLineage.murex, e.systemLineage.primary,
    ])),
    keyMatrix: objectsOf(cols(qs.keyMatrix), src.keyMatrix.map(k => [k.keyId, k.concept, k.temenosKey, k.sapKey, k.tsysKey, k.murexKey, k.masterJoinKey, k.cardinality, k.pitfall])),
    coaStructure: objectsOf(cols(qs.coaStructure), src.coaStructure.map(c => [c.dim, c.name, c.codeFormat, c.sapField, c.rule, c.example])),
    coaSourceMap: objectsOf(cols(qs.coaSourceMap), src.coaSourceMap.map(c => [c.dimension, c.temenos, c.sap, c.tsys, c.murex, c.consumers, c.confidence])),
    coaRules: objectsOf(ruleCols, ruleRows.map(r => ruleCols.map(c => r[c]))),
    counts: objectsOf(['archetypes', 'diffs', 'material_diffs', 'transients', 'inter_product', 'drivers'],
      [[src.counts.archetypes, src.counts.diffs, src.counts.materialDiffs, src.counts.transients, src.counts.interProduct, src.counts.drivers]]),
  };
  const reg2 = mapLive(raw);
  assert(reg2.events.length === 394, 'live mapping keeps 394 events');
  assert(reg2.events.every(e => e.arcId && e.stgId && e.prdId), 'live events carry arc/stg/prd ids');
  const int111 = reg2.events.find(e => e.evtId === 'EVT-0111');
  assert(int111.arcId === 'INT_INC' && int111.fprId === 'FPR-A009' && int111.gaapDifference === 'Material', 'EVT-0111 maps to INT_INC/FPR-A009/Material');
  assert(int111.posting.debitCoa.split('-').length === 9, 'EVT-0111 COA string parses to 9 segments');
  assert(reg2.coa.structure.length === 9 && reg2.coa.rules.PL.length === 9, 'COA structure + PL rule row map fully');
  assert(reg2.keyMatrix.length === 12, 'key matrix maps 12 rows');
  const warns = validateRegistry(reg2, computeRegistryMetrics(reg2.events, reg2.lines, reg2.stages));
  assert(warns.length === 0, 'live registry passes client-side invariants: ' + warns.join('; '));
  boot(reg2);
  assert(/394 Events/.test(getEl('registryPill').innerHTML), 'pill re-renders after live swap');
  console.log('LIVE MAP TEST PASSED: UC-shaped rows -> mapLive -> boot re-renders the overview from the swapped registry');
  /* hand the helpers to the outer assertions */
  globalThis.__wg = {
    getEl,
    lanesHtml: () => getEl('lanes').innerHTML,
    trace: (kind, token) => setTrace(kind, token),
    untrace: () => clearTrace(),
    railTab: (t) => setRailTab(t),
  };
})();`;

/* expose getElementById to the harness */
const prelude = 'const getEl = (id) => document.getElementById(id);\n';
/* run the wireframe script in this context */
new Function(prelude + script + harness)();

/* flush the async dossier shimmer */
const pending = timeouts.splice(0);
pending.forEach(fn => fn());

/* assertions */
const get = id => document.getElementById(id);
const pill = get('registryPill').textContent || get('registryPill').innerHTML;
const assert = (cond, msg) => { if (!cond) { console.error('FAIL:', msg); process.exit(1); } };
assert(/394 Events/.test(pill), 'registry pill says 394 Events: ' + pill);
assert(/26 Product Lines/.test(pill), 'registry pill says 26 Product Lines');
const dossier = get('dossier').innerHTML;
assert(/EVT-0111/.test(get('dossierSub').textContent || ''), 'dossier defaulted to EVT-0111 (registry INT_INC event), got: ' + get('dossierSub').textContent);
assert(/INT_INC/.test(dossier), 'dossier shows INT_INC badge');
assert(/FPR-A009/.test(dossier), 'dossier shows FPR-A009');
assert(/Material GAAP Divergence/.test(dossier), 'dossier shows material pill');
assert(/ACDOCA coding block/.test(dossier), 'dossier shows full 9-dim COA stringing');
assert(/RACCT/.test(dossier), 'COA strip shows SAP field RACCT');
assert(/NII \(HI\)/.test(dossier), 'reg report tag NII (HI) present');
assert(get('eventList').innerHTML.includes('EVT-0108'), 'event list shows STG-05 mortgage events');
assert(/6 of 28 events/.test(get('eventsCount').textContent || ''), 'events count reads 6 of 28, got: ' + get('eventsCount').textContent);
assert(/Servicing &amp; Ongoing Activity|Servicing & Ongoing Activity/.test(get('eventsTitle').textContent || get('eventsTitle').innerHTML), 'events title names STG-05');

/* full metrics ribbon: every registry count on screen, from DATA.counts only */
const ribbon = get('kpiRibbon').textContent || get('kpiRibbon').innerHTML || '';
assert(/394/.test(ribbon) && /Events/.test(ribbon), 'ribbon shows 394 Events');
assert(/26/.test(ribbon) && /Product Lines/.test(ribbon), 'ribbon shows 26 Product Lines');
assert(/75/.test(ribbon) && /Accounting Archetypes/.test(ribbon), 'ribbon shows 75 archetypes');
assert(/28/.test(ribbon) && /\/ 49 total/.test(ribbon), 'ribbon shows 28/49 material divergences');
assert(/43/.test(ribbon) && /In-Flight/.test(ribbon), 'ribbon shows TRN 43');
assert(/49/.test(ribbon) && /Cross-LOB/.test(ribbon), 'ribbon shows XPL 49');
assert(/84/.test(ribbon) && /FP&amp;A Drivers|FP&A Drivers/.test(ribbon), 'ribbon shows DRV 84');

/* flow & rails: lanes, stage association summary, rail tabs, follow-the-data tracing */
const lanesHtml = globalThis.__wg.lanesHtml();
const laneCount = (lanesHtml.match(/data-lane=/g) || []).length;
assert(laneCount === 10, 'data lanes render one column per lifecycle stage, got ' + laneCount);
assert(/Temenos|SAP FPSL|TSYS|Murex/.test(lanesHtml), 'lanes name the systems posting per stage');
assert(lanesHtml.includes('ARC') && lanesHtml.includes('feeds'), 'lanes show archetype and regulatory feed counts');
assert(/6 of 161 events in scope/.test(get('stageCount').textContent || ''), 'stage summary counts product vs registry events, got: ' + (get('stageCount').textContent || ''));
assert(get('stagePanel').innerHTML.includes('FIM nodes touched'), 'stage summary lists FIM nodes touched');
globalThis.__wg.railTab('event');
globalThis.__wg.railTab('stage');

/* follow-the-data trace: COA segment 150220 (interest receivable) lights up the lending stages */
globalThis.__wg.trace('coa', '150220');
const traceText = get('traceBar').textContent || get('traceBar').innerHTML || '';
assert(/Follow the data/.test(traceText) && /150220/.test(traceText), 'trace bar shows the COA segment being followed, got: ' + traceText);
const lanesTraced = globalThis.__wg.lanesHtml();
const dimmed = (lanesTraced.match(/class="lane[^"]*dim"/g) || []).length;
const lit = (lanesTraced.match(/data-lane=/g) || []).length - dimmed;
assert(dimmed > 0 && dimmed < 10, 'trace dims the stages with no matching event, dimmed=' + dimmed);
assert(lit >= 1 && lit < 10, 'trace keeps only the matching stages lit, lit=' + lit);
globalThis.__wg.untrace();
assert((globalThis.__wg.lanesHtml().match(/class="lane[^"]*dim"/g) || []).length === 0, 'clearing the trace relights every stage');
assert(get('traceBar').innerHTML === '', 'trace bar empties after clear');

console.log('BOOT SMOKE TEST PASSED: pill, 7-cell metrics ribbon, flow & rails (lanes + stage association + rail tabs), follow-the-data tracing, dossier EVT-0111, COA stringing, events panel all render from the registry');

/* published pipeline run: chip freshness + per-stage health dots (microtasks flush before this fires) */
setImmediate(() => {
  try {
    const chipText = get('liveChip').querySelector('span').textContent || get('liveChip').innerHTML;
    assert(/pipeline run run-TEST/.test(chipText) && /3\/3 checks/.test(chipText), 'chip shows the published run, got: ' + chipText);
    const lanesRun = globalThis.__wg.lanesHtml();
    const dots = (lanesRun.match(/class="pdot ok"/g) || []).length;
    assert(dots === 10, 'all 10 stage lanes show a green published-run dot, got ' + dots);
    console.log('PIPELINE RUN TEST PASSED: the published snapshot drives the chip freshness line and the per-stage health dots');
  } catch (err) { console.error('FAIL:', (err && err.message) || err); process.exit(1); }
});
