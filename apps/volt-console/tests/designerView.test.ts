import { describe, expect, it } from "vitest";
import { businessView, dataView, DEFAULT_SLOTS, designerKpis, EXAMPLE_CONFIG, namedSystems,
         techView, SYSTEM_KIND_SPECS, type SchemaTableLite } from "../src/designerView";

const loanTables: SchemaTableLite[] = [
  { name: "fsi_d_contract", layer: "Operational - core banking", grain: "one row per instrument", rows: 1440 },
  { name: "fct_event", layer: "Events", grain: "one row per booking event", rows: 38200 },
  { name: "fct_journal", layer: "Ledger", grain: "one row per journal leg", rows: 91500 },
  { name: "fsdm_f_invoice", layer: "Subledger - AP/AR", grain: "one row per open or settled invoice", rows: 640 },
  { name: "fsdm_f_treasury_item", layer: "Subledger - treasury", grain: "one row per treasury item", rows: 210 },
  { name: "ent_d_connector", layer: "Enterprise - integration", grain: "one row per registered connector", rows: 9 },
  { name: "fct_ifrs17_measurement", layer: "Insurance - measurement", grain: "one row per group", rows: 610 },
  { name: "ins_f_valuation", layer: "Insurance - valuation", grain: "one row per valuation step", rows: 2200 },
];

describe("designerView", () => {
  it("EXAMPLE_CONFIG names every slot; DEFAULT_SLOTS names none", () => {
    for (const s of EXAMPLE_CONFIG.systems) expect(s.name.trim().length).toBeGreaterThan(0);
    expect(namedSystems(EXAMPLE_CONFIG.systems).length).toBe(EXAMPLE_CONFIG.systems.length);
    expect(namedSystems(DEFAULT_SLOTS).length).toBe(0);
  });

  it("businessView has six steps and surfaces named systems as owners", () => {
    const generic = businessView(DEFAULT_SLOTS);
    expect(generic).toHaveLength(6);
    expect(generic.every((s) => s.owns.length === 0)).toBe(true);
    const built = businessView(EXAMPLE_CONFIG.systems);
    expect(built.some((s) => s.owns.some((o) => o.startsWith("Temenos")))).toBe(true);
    expect(built.some((s) => s.owns.some((o) => o.includes("Fusion")))).toBe(true);
    // the subledgers own the close alongside the ERP
    const close = built.find((s) => s.title === "Close & consolidate");
    expect(close?.owns).toContain("Coupa");
    expect(close?.owns).toContain("Oracle Fusion Fixed Assets");
  });

  it("techView carries the user-named systems into the source layer and the right engines per family", () => {
    const tech = techView(EXAMPLE_CONFIG.systems, ["MORTGAGE"]);
    expect(tech.layers.length).toBeGreaterThanOrEqual(5);
    const nodes = tech.layers.flatMap((l) => l.nodes);
    // the user's core banking name lands in the source layer, the ERP on the thin GL
    expect(nodes.find((n) => n.id === "src_core")?.system).toBe("Temenos Transact");
    expect(nodes.find((n) => n.id === "op_gl")?.system).toBe("Oracle Fusion ERP");
    // the named subledgers appear as accounting-flow source nodes
    const coupa = nodes.find((n) => n.system === "Coupa");
    expect(coupa?.flows).toBe("a");
    expect(coupa?.role).toMatch(/procure|purchase order/i);
    const assets = nodes.find((n) => n.system === "Oracle Fusion Fixed Assets");
    expect(assets?.role).toMatch(/fixed-asset|depreciation/i);
    const all = tech.layers.flatMap((l) => l.nodes).map((n) => `${n.title} ${n.role}`).join(" ");
    expect(all).toMatch(/ECL|IFRS 9/);
    // flows: accounting-only and risk-only nodes both exist
    const flows = tech.layers.flatMap((l) => l.nodes).map((n) => n.flows);
    expect(flows).toContain("a");
    expect(flows).toContain("r");
    // insurance family swaps the actuarial engine in and drops ECL
    const pnc = techView(EXAMPLE_CONFIG.systems, ["PNC"]).layers.flatMap((l) => l.nodes).map((n) => n.title).join(" ");
    expect(pnc).toMatch(/IFRS 17/);
    expect(pnc).not.toMatch(/ECL/);
  });

  it("dataView picks the family's own slice from the real schema and flags gaps", () => {
    const mortgage = dataView("MORTGAGE", loanTables);
    expect(mortgage.chosen.map((t) => t.name)).toContain("fsi_d_contract");
    expect(mortgage.chosen.map((t) => t.name)).toContain("fct_journal");
    expect(mortgage.chosen.map((t) => t.name)).not.toContain("ins_f_valuation");
    expect(mortgage.chosen.map((t) => t.name)).toContain("fsdm_f_invoice");
    expect(mortgage.chosen.map((t) => t.name)).toContain("fsdm_f_treasury_item");
    expect(mortgage.gaps.join(" ")).toMatch(/fsi_d_loan_contract/);
    // ERP subledger tables the model does not hold surface as design gaps, never as data
    expect(mortgage.gaps).toContain("fsdm_d_fixed_asset");
    expect(mortgage.gaps).toContain("fsdm_f_purchase_order");
    const pnc = dataView("PNC", loanTables);
    expect(pnc.chosen.map((t) => t.name)).toContain("fct_ifrs17_measurement");
    expect(pnc.chosen.map((t) => t.name)).not.toContain("fsi_d_loan_contract");
    // unknown family falls back to the mortgage slice rather than erroring
    expect(dataView("WIDGETS", loanTables).chosen.map((t) => t.name)).toContain("fsi_d_contract");
  });

  it("designerKpis derive from the built views, never estimates", () => {
    const business = businessView(EXAMPLE_CONFIG.systems);
    const tech = techView(EXAMPLE_CONFIG.systems, ["MORTGAGE"]);
    const data = dataView("MORTGAGE", loanTables);
    const kpis = designerKpis(business, tech, data);
    expect(kpis).toHaveLength(6);
    expect(kpis[0].value).toBe(6);
    expect(kpis[2].value).toBe(tech.layers.reduce((a, l) => a + l.nodes.length, 0));
    expect(kpis[4].value).toBe(data.chosen.length);
    expect(kpis[5].value).toBe(data.gaps.length);
    expect(kpis.every((k) => Number.isInteger(k.value) && k.value >= 0)).toBe(true);
  });

  it("system specs cover the nine kinds, each with suggestions", () => {
    expect(SYSTEM_KIND_SPECS).toHaveLength(9);
    for (const spec of SYSTEM_KIND_SPECS) expect(spec.suggestions.length).toBeGreaterThan(0);
    expect(SYSTEM_KIND_SPECS.find((s) => s.kind === "erp_subs")?.suggestions).toContain("Coupa");
  });
});
