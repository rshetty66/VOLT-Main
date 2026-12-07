import { describe, expect, it } from "vitest";
import { businessView, capabilityView, dataView, DEFAULT_SLOTS, designerKpis, EXAMPLE_CONFIG, KIND_CAPABILITIES,
         KIND_GROUPS, lineageFor, namedSystems, nodeTiers, promptIdeas, techView, SYSTEM_KIND_SPECS,
         type SchemaTableLite } from "../src/designerView";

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
    const caps = capabilityView(EXAMPLE_CONFIG.systems, business);
    const kpis = designerKpis(business, tech, data, caps);
    expect(kpis).toHaveLength(7);
    expect(kpis[0].value).toBe(6);
    expect(kpis[2].value).toBe(tech.layers.reduce((a, l) => a + l.nodes.length, 0));
    expect(kpis[4].value).toBe(data.chosen.length);
    expect(kpis[5].value).toBe(data.gaps.length);
    expect(kpis[6].value).toBe(caps.covered);
    expect(kpis.every((k) => Number.isInteger(k.value) && k.value >= 0)).toBe(true);
  });

  it("system specs cover the ten kinds - hyperscalers included - each with a full applications dropdown", () => {
    expect(SYSTEM_KIND_SPECS).toHaveLength(10);
    for (const spec of SYSTEM_KIND_SPECS) expect(spec.suggestions.length).toBeGreaterThanOrEqual(4);
    for (const spec of SYSTEM_KIND_SPECS) for (const s of spec.suggestions) expect(s).toBe(s.trim());
    expect(SYSTEM_KIND_SPECS.find((s) => s.kind === "erp_subs")?.suggestions).toContain("Coupa");
    const cloud = SYSTEM_KIND_SPECS.find((s) => s.kind === "cloud");
    expect(cloud?.suggestions).toEqual(expect.arrayContaining(["AWS", "Microsoft Azure", "Google Cloud Platform", "AWS Redshift"]));
    // the picker's groups organize every kind exactly once - none left flat, none duplicated
    const grouped = KIND_GROUPS.flatMap((g) => g.kinds);
    expect([...grouped].sort()).toEqual(SYSTEM_KIND_SPECS.map((s) => s.kind).sort());
    expect(new Set(grouped).size).toBe(grouped.length);
  });

  it("every value-stream step declares the capabilities it needs, tied to the named systems", () => {
    const steps = businessView(EXAMPLE_CONFIG.systems);
    const catalog = new Set(Object.values(KIND_CAPABILITIES).flatMap((list) => list.map((c) => c.id)));
    for (const s of steps) {
      expect(s.needs.every((id) => catalog.has(id))).toBe(true);
      expect(s.needs.every((id) => capabilityView(EXAMPLE_CONFIG.systems, steps).rows.some((r) => r.capability.id === id))).toBe(true);
    }
    // credit measurement needs the ML platform, which only a named cloud provides
    const measure = steps.find((s) => s.title === "Measure credit & value");
    expect(measure?.needs).toContain("ml_platform");
    // with nothing named, every required capability is uncovered
    const bare = capabilityView(DEFAULT_SLOTS, businessView(DEFAULT_SLOTS));
    expect(bare.required).toBeGreaterThan(0);
    expect(bare.covered).toBe(0);
    // the worked example covers every required capability
    const built = capabilityView(EXAMPLE_CONFIG.systems, steps);
    expect(built.covered).toBe(built.required);
    // dropping the cloud system uncovers exactly the cloud-only capability on the critical path
    const noCloud = capabilityView(EXAMPLE_CONFIG.systems.filter((s) => s.kind !== "cloud"), steps);
    expect(noCloud.covered).toBe(noCloud.required - 1);
    const missing = noCloud.rows.find((r) => r.steps.length > 0 && r.systems.length === 0);
    expect(missing?.capability.id).toBe("ml_platform");
  });

  it("techView adds a cloud platform layer for named hyperscalers, wired into provisioning", () => {
    // no cloud named: no layer, no do-nothing architecture
    const plain = techView(DEFAULT_SLOTS, ["MORTGAGE"]);
    expect(plain.layers.find((l) => l.id === "L_cld")).toBeUndefined();
    const tech = techView(EXAMPLE_CONFIG.systems, ["MORTGAGE"]);
    const cld = tech.layers.find((l) => l.id === "L_cld");
    expect(cld?.title).toBe("Cloud platform");
    const aws = cld?.nodes.find((n) => n.system === "AWS");
    expect(aws?.role).toMatch(/Redshift|S3/i);
    // the cloud node feeds the provisioning area, and lineage of a landing table passes through it
    expect(tech.wiring).toContainEqual([`cld_${aws?.title}`, "pv_land", "managed storage + compute"]);
    // multiple hyperscalers each get their own node and their own wiring
    const multi = techView([...EXAMPLE_CONFIG.systems, { kind: "cloud" as const, name: "Microsoft Azure", id: "cloud_b" }], ["MORTGAGE"]);
    const multiCld = multi.layers.find((l) => l.id === "L_cld");
    expect(multiCld?.nodes.map((n) => n.system)).toEqual(expect.arrayContaining(["AWS", "Microsoft Azure"]));
    expect(multiCld?.nodes.find((n) => n.system === "Microsoft Azure")?.role).toMatch(/Synapse|Data Lake/i);
    // the cloud nodes each feed provisioning, on top of the source layer's own feed
    const intoProv = multi.wiring.filter(([, b]) => b === "pv_land");
    expect(intoProv.filter(([a]) => a.startsWith("cld_"))).toHaveLength(2);
    expect(intoProv.some(([a]) => a === "src_core")).toBe(true);
  });

  it("lineageFor traces a dataset or event through the layers in order, along real wiring", () => {
    const tech = techView(EXAMPLE_CONFIG.systems, ["MORTGAGE"]);
    // fct_event: the core lands it through the cloud platform, provisioning verifies it - in layer order
    const ev = lineageFor(tech, "fct_event");
    expect(ev.nodes).toEqual(["src_core", "cld_AWS", "pv_land", "pv_ver"]);
    expect(ev.edges).toContainEqual(["src_core", "pv_land"]);
    expect(ev.edges).toContainEqual(["cld_AWS", "pv_land"]);
    expect(ev.edges).toContainEqual(["pv_land", "pv_ver"]);
    // fct_gl_balance fans out from the detailed balances to GL, analytics and reporting
    const gl = lineageFor(tech, "fct_gl_balance");
    expect(gl.nodes[0]).toBe("op_detbal");
    expect(gl.nodes).toContain("op_gl");
    expect(gl.nodes).toContain("rp_close");
    expect(gl.edges).toContainEqual(["op_detbal", "op_gl"]);
    expect(gl.edges).toContainEqual(["op_gl", "rp_close"]);
    // a token nothing touches yields an empty, non-throwing lineage
    expect(lineageFor(tech, "no_such_table")).toEqual({ nodes: [], edges: [] });
  });

  it("tech view carries CoA tiers, engine sub-groups and the foundation layer", () => {
    const tech = techView(EXAMPLE_CONFIG.systems, ["MORTGAGE"]);
    // the foundation layer holds exactly the two under-the-board services
    const fnd = tech.layers.find((l) => l.id === "L_fnd");
    expect(fnd?.nodes.map((n) => n.id)).toEqual(["fnd_gov", "fnd_mdm"]);
    // the engines zone groups every node exactly once
    const eng = tech.layers.find((l) => l.id === "L_eng");
    expect(eng?.groups?.map((g) => g.caption)).toEqual(expect.arrayContaining(["Accounting rules engine", "General ledger", "Measurement engines"]));
    const grouped = eng?.groups?.flatMap((g) => g.ids) ?? [];
    const engIds = eng?.nodes.map((n) => n.id) ?? [];
    expect(new Set(grouped).size).toBe(grouped.length);
    expect(grouped.every((id) => engIds.includes(id))).toBe(true);
    // FTP & cost allocation stays loose, like the reference map's ungrouped engines
    expect(grouped).not.toContain("op_ftp");
    // CoA tiers derive from the datasets: the thin GL touches only the GL segment,
    // the detailed balances span thin + thick, enterprise dimensions are analytical
    const byId = new Map(tech.layers.flatMap((l) => l.nodes).map((n) => [n.id, n]));
    expect(nodeTiers(byId.get("op_gl")!)).toEqual(["thin"]);
    expect(nodeTiers(byId.get("op_detbal")!)).toEqual(["thin", "thick"]);
    expect(nodeTiers(byId.get("pv_dim")!)).toEqual(["analytical"]);
    expect(nodeTiers(byId.get("cn_cfo")!)).toEqual([]);
  });

  it("promptIdeas tailors three grounded questions to the node's layer, events and datasets", () => {
    const tech = techView(EXAMPLE_CONFIG.systems, ["MORTGAGE"]);
    const find = (id: string) => {
      for (const layer of tech.layers) {
        const node = layer.nodes.find((n) => n.id === id);
        if (node) return { node, layer };
      }
      throw new Error(`no node ${id}`);
    };
    for (const layer of tech.layers) {
      // every layer answers for the layer as a whole too
      const layerIdeas = promptIdeas({ id: `${layer.id}_layer`, title: layer.title, role: layer.control, flows: "ar" }, layer);
      expect(layerIdeas.length).toBe(3);
      expect(layerIdeas.every((q) => q.includes(layer.title))).toBe(true);
    }
    // a source node names its system and its event types
    const src = find("src_core");
    const srcIdeas = promptIdeas(src.node, src.layer);
    expect(srcIdeas).toHaveLength(3);
    expect(srcIdeas.join(" ")).toContain(src.node.system ?? "");
    expect(srcIdeas.join(" ")).toMatch(/ORIGINATION/);
    // an engine node names its datasets
    const gl = find("op_gl");
    const glIdeas = promptIdeas(gl.node, gl.layer);
    expect(glIdeas.join(" ")).toMatch(/fct_gl_balance/);
    // an unknown layer still answers rather than erroring
    expect(promptIdeas(src.node, { ...src.layer, id: "L_none" }).length).toBe(3);
  });
});
