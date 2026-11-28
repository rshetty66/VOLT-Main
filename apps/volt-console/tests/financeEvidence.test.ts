import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { REFERENCE_MODEL, validateFinanceModel } from "../shared/financeReference";
import { applyChanges, parseChange } from "../shared/financeChat";
import { scenarioTurn } from "../server/financeChat";
import { importTaxonomy } from "../server/financeTaxonomy";

const enc = (s: string) => new TextEncoder().encode(s);
const signal = new AbortController().signal;
const replying = (obj: unknown, seen: { content?: string } = {}) => ({
  messages: { create: async (req: { messages: { content: string }[] }) => { seen.content = req.messages.at(-1)?.content; return { content: [{ type: "text", text: JSON.stringify(obj) }], usage: { input_tokens: 1, output_tokens: 1 } }; } },
});

describe("evidence badges", () => {
  it("records source, hypothesis and decision, and a source claim without a source stays a hypothesis", () => {
    expect(parseChange({ op: "set_evidence", target: "cap:Close Management", status: "source" })).toEqual({ op: "set_evidence", target: "cap:Close Management", status: "hypothesis" });
    const r = applyChanges(REFERENCE_MODEL, [
      { op: "set_evidence", target: "cap:Close Management", status: "source", source: "close-survey.xlsx" },
      { op: "set_evidence", target: "agent:" + REFERENCE_MODEL.agents[0].id, status: "decision", note: "Controller to choose" },
      { op: "set_evidence", target: "cmp:nope", status: "hypothesis" },
    ]);
    expect(r.applied).toHaveLength(2);
    expect(r.rejected[0]).toMatch(/nope/);
    expect(r.model.evidence?.["cap:Close Management"]).toEqual({ status: "source", source: "close-survey.xlsx" });
    expect(validateFinanceModel({ ...REFERENCE_MODEL, evidence: { "cap:Close Management": { status: "source" } } })[0]).toMatch(/names no source/);
  });

  it("removing an agent also removes its evidence, so the model stays valid", () => {
    const id = REFERENCE_MODEL.agents[0].id;
    const withEv = applyChanges(REFERENCE_MODEL, [{ op: "set_evidence", target: `agent:${id}`, status: "decision" }]).model;
    const r = applyChanges(withEv, [{ op: "remove_agent", id }]);
    expect(r.rejected).toEqual([]);
    expect(r.model.evidence?.[`agent:${id}`]).toBeUndefined();
  });

  it("sends attached files to the assistant and trusts only sources that were attached", async () => {
    const seen: { content?: string } = {};
    const client = replying({ bullets: ["ok", "ok"], links: [], changes: [
      { op: "set_evidence", target: "cap:Close Management", status: "source", source: "close-survey.xlsx" },
      { op: "set_evidence", target: "cap:Forecasting", status: "source", source: "made-up.pdf" },
    ] }, seen);
    const r = await scenarioTurn(REFERENCE_MODEL, [], "Close takes 9 days", true, signal, client as never, [{ name: "close-survey.xlsx", text: "Close days: 9 <script>" }]);
    expect(seen.content).toContain('<file name="close-survey.xlsx">');
    expect(seen.content).not.toContain("<script>");
    expect(r.model.evidence?.["cap:Close Management"]?.status).toBe("source");
    expect(r.model.evidence?.["cap:Forecasting"]?.status).toBe("hypothesis");
  });
});

describe("client taxonomy import", () => {
  const csv = "L1,L2,L3,PCF,L4,Impact\nRecord to Report,Close Management,Period Close,,Track close task status,high\n,,,,Summarise close issues,\nRecord to Report,Treasury,Cash,9.3.2.6,Forecast cash,M\n";

  it("rebuilds the model on a CSV taxonomy and keeps every link valid", async () => {
    const r = await importTaxonomy(REFERENCE_MODEL, "client.csv", enc(csv));
    expect(validateFinanceModel(r.model)).toEqual([]);
    expect(r.model.taxonomy.map((t) => t.l1)).toEqual(["Record to Report"]);
    expect(r.model.capabilities.map((c) => c.name)).toEqual(["Close Management", "Treasury"]);
    expect(r.model.capabilities[0]).toEqual(REFERENCE_MODEL.capabilities.find((c) => c.name === "Close Management"));
    expect(r.model.capabilities[1]).toEqual({ name: "Treasury", components: [], today: 1, target: 1 });
    // A rating from the file is sourced; one the file leaves blank is a hypothesis.
    expect(r.model.evidence?.["l4:Track close task status"]).toMatchObject({ status: "source", source: "client.csv" });
    expect(r.model.evidence?.["l4:Summarise close issues"]).toBeUndefined();
    expect(r.model.agents.every((a) => a.activities.every((n) => ["Track close task status", "Summarise close issues", "Forecast cash"].includes(n)))).toBe(true);
    expect(r.summary[0]).toMatch(/1 L1 process, 2 capabilities and 3 activities/);
  });

  it("reads Excel and JSON too", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Taxonomy");
    ws.addRows([["Level 1", "Level 2", "Level 3", "Level 4"], ["FP&A", "Forecasting", "Rolling Forecast", "Run scenario analysis"], ["FP&A", "Planning", "Budget", "Collect inputs"]]);
    const x = await importTaxonomy(REFERENCE_MODEL, "t.xlsx", new Uint8Array(await wb.xlsx.writeBuffer()));
    expect(x.model.capabilities.map((c) => c.name)).toEqual(["Forecasting", "Planning"]);
    const j = await importTaxonomy(REFERENCE_MODEL, "t.json", enc(JSON.stringify([{ l1: "O2C", pcf: "9.2", groups: [{ name: "Billing", processes: [{ name: "Invoicing", activities: ["Generate invoices", { name: "Draft letters", impact: "high" }] }] }] }])));
    expect(j.model.taxonomy[0].pcf).toBe("9.2");
    expect(j.model.evidence?.["l4:Draft letters"]?.status).toBe("source");
  });

  it("rejects a malformed taxonomy with a message that names the problem", async () => {
    await expect(importTaxonomy(REFERENCE_MODEL, "t.csv", enc("Name,Owner\nA,B\n"))).rejects.toThrow(/L1, L2, L3 and L4/);
    await expect(importTaxonomy(REFERENCE_MODEL, "t.csv", enc("L1,L2,L3,L4\nR2R,Close,,Track\n"))).rejects.toThrow(/Row 2 needs an L1, L2, L3 and L4/);
    await expect(importTaxonomy(REFERENCE_MODEL, "t.csv", enc("L1,L2,L3,L4,Impact\nR2R,Close,Period,Track,huge\n"))).rejects.toThrow(/Row 2: Impact "huge"/);
    await expect(importTaxonomy(REFERENCE_MODEL, "t.json", enc("{bad"))).rejects.toThrow(/could not be read/);
    await expect(importTaxonomy(REFERENCE_MODEL, "t.json", enc(JSON.stringify([{ l1: "R2R", groups: [{ name: "Close" }] }])))).rejects.toThrow(/R2R > Close has no "processes" list/);
    await expect(importTaxonomy(REFERENCE_MODEL, "t.pdf", enc("x"))).rejects.toThrow(/\.json, \.xlsx or \.csv/);
  });

  it("drops an unknown APQC PCF id and says so", async () => {
    const r = await importTaxonomy(REFERENCE_MODEL, "t.csv", enc("L1,L2,L3,PCF,L4\nR2R,Close,Period,99.99.99,Track\n"));
    expect(r.model.taxonomy[0].groups[0].processes[0].pcf).toBeUndefined();
    expect(r.summary.join(" ")).toMatch(/Unknown APQC PCF ids dropped: 99.99.99/);
  });
});
