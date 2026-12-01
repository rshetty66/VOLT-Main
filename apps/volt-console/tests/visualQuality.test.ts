/** The deck-quality gates: a block that would draw as an empty box, or a target architecture where nothing changes, is refused. */
import { describe, expect, it } from "vitest";
import { archQualityGaps, brokenVisualBlocks, viewQualityGaps } from "../shared/views";
import { loadCatalog } from "../server/catalog";
import { runLocalTool, schemas } from "../server/tools";

const chart = '```chart\n{"type":"bar","title":"Days","unit":"days","labels":["Today","Target"],"series":[{"name":"Close","values":[8,5]}]}\n```';
const chartBroken = '```chart\n{"type":"bar","title":"Days","labels":["Today"],"series":[{"name":"Now","values":[8]}\n```';
const lifecycleBroken = '```lifecycle\n{"title":"Mortgage","product":"Mortgage","stages":[{"name":"Originate","change":"x"}]}\n```'; // two stages minimum
const processBroken = '```process\n{"title":"Flow","lanes":["Ops"],"steps":[{"lane":"Ops","name":"Only one"}]}\n```'; // two steps minimum
const mermaidBroken = "```mermaid\nthis is not a diagram\n```";

// A stack where nothing changes, with the three flows that pass the flows check: the 2026-11-30 deck drew four like this.
const archAllKeep = (title: string) =>
  '```architecture\n{"title":"' + title + '","layers":[' +
  '{"name":"Source systems","items":[{"name":"Core banking","status":"keep"},{"name":"EPM","status":"keep"}]},' +
  '{"name":"Close","items":[{"name":"Consolidation","status":"keep"}]}],' +
  '"flows":[{"from":"Core banking","to":"Consolidation","label":"balances"},{"from":"EPM","to":"Consolidation","label":"journals"},{"from":"Core banking","to":"EPM","label":"master data"}],"note":"n"}\n```';

// A stack that passes the quality gate: something is built, something moves between the layers.
const archGood = (title: string) =>
  '```architecture\n{"title":"' + title + '","layers":[' +
  '{"name":"Source systems","items":[{"name":"Core banking","status":"keep"},{"name":"Hub","status":"new"}]},' +
  '{"name":"Reporting","items":[{"name":"Board pack","status":"new"}]}],' +
  '"flows":[{"from":"Core banking","to":"Hub","label":"events"},{"from":"Hub","to":"Board pack","label":"balances"},{"from":"Core banking","to":"Board pack","label":"reports"}],"note":"n"}\n```';

describe("brokenVisualBlocks", () => {
  it("names every block that would draw as an empty box", () => {
    const md = `## One\n\n${chartBroken}\n\n${lifecycleBroken}\n\n${processBroken}\n\n${mermaidBroken}`;
    const gaps = brokenVisualBlocks(md);
    expect(gaps.length).toBe(4);
    expect(gaps[0]).toMatch(/1st `chart` block does not parse/);
    expect(gaps[1]).toMatch(/1st `process` block does not parse/);
    expect(gaps[2]).toMatch(/1st `lifecycle` block does not parse/);
    expect(gaps[3]).toMatch(/1st `mermaid` block does not start with a diagram type/);
  });

  it("counts blocks of a kind so the writer finds the right one", () => {
    const md = `## One\n\n${chart}\n\n${chartBroken}`;
    expect(brokenVisualBlocks(md)).toEqual([expect.stringMatching(/2nd `chart` block does not parse/)]);
  });

  it("passes valid blocks in every visual kind", () => {
    const lifecycle = '```lifecycle\n{"title":"M","product":"M","stages":[{"name":"a","change":"x"},{"name":"b","change":"y"},{"name":"c","change":"z"}]}\n```';
    const process = '```process\n{"title":"F","lanes":["Ops"],"steps":[{"lane":"Ops","name":"One"},{"lane":"Ops","name":"Two"}]}\n```';
    const fim = '```fim\n{"title":"FIM","chain":[{"level":"Source","items":["Core banking"]},{"level":"Instrument","items":["Contract"]},{"level":"GL balance","items":["1030"]}],"adjustments":[],"keys":["Entity"]}\n```';
    const taxonomy = '```taxonomy\n{"title":"T","l1":"Record to report","groups":[{"name":"G1","processes":[{"name":"P1","activities":["a"]}]},{"name":"G2","processes":[{"name":"P2"}]}]}\n```';
    expect(viewQualityGaps([chart, archGood("Technology reference architecture: target"), lifecycle, process, fim, taxonomy, "```mermaid\nflowchart LR\nA-->B\n```"].join("\n\n"))).toEqual([]);
  });
});

describe("archQualityGaps", () => {
  it("refuses a required-view architecture where every component is kept", () => {
    const gaps = archQualityGaps(archAllKeep("Technology reference architecture: target"));
    expect(gaps[0]).toMatch(/marks every component \(kept\)/);
  });

  it("leaves a current-state stack alone", () => {
    expect(archQualityGaps(archAllKeep("Current-state architecture: close today"))).toEqual([]);
  });

  it("asks for the data flows when the stack has none to speak of", () => {
    const noFlows = '```architecture\n{"title":"AI finance lens: target","layers":[' +
      '{"name":"Operating model","items":[{"name":"Control tower","status":"new"},{"name":"CoE","status":"new"}]},' +
      '{"name":"Decisions","items":[{"name":"Matcher","status":"new"}]}],"flows":[]}\n```';
    expect(archQualityGaps(noFlows)).toEqual([expect.stringMatching(/draws 0 flows/)]);
  });
});

describe("create_file gate", () => {
  const catalog = loadCatalog();
  it("refuses a file carrying a block that would draw as an empty box", () => {
    const input = schemas.create_file.parse({ format: "slides", title: "Market outlook", markdown: `## Chart\n\n${chartBroken}` });
    const r = runLocalTool(catalog, "create_file", input);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/1st `chart` block does not parse/);
  });

  it("refuses a finance transformation deck whose required architectures all keep", () => {
    // Every required view present (so missingViews passes) and the technology stack all-(kept): the gate must
    // still refuse it, which is exactly what shipped in the Product-to-GL deck of 2026-11-30.
    const md = ["# Product-to-GL close\n\n## Plan\n\nTransform the close.",
      '```process\n{"title":"Close flow","lanes":["Ops"],"steps":[{"lane":"Ops","name":"Post"},{"lane":"Ops","name":"Close"}]}\n```',
      '```taxonomy\n{"title":"T","l1":"Record to report","groups":[{"name":"G1","processes":[{"name":"P1","activities":["a"]}]},{"name":"G2","processes":[{"name":"P2"}]}]}\n```',
      archGood("Business reference architecture: target"),
      archAllKeep("Technology reference architecture: target"),
      '```lifecycle\n{"title":"M","product":"M","stages":[{"name":"a","change":"x"},{"name":"b","change":"y"},{"name":"c","change":"z"}]}\n```',
      archGood("AI finance lens: target"),
      archGood("Agentic finance platform: target"),
      '```fim\n{"title":"FIM","chain":[{"level":"Source","items":["Core banking"]},{"level":"Instrument","items":["Contract"]},{"level":"GL balance","items":["1030"]}],"adjustments":[],"keys":["Entity"]}\n```',
    ].join("\n\n");
    const input = schemas.create_file.parse({ format: "slides", title: "Product-to-GL close", markdown: md });
    const r = runLocalTool(catalog, "create_file", input);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/Technology reference architecture: target.*marks every component \(kept\)/s);
  });
});
