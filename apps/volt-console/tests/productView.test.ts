import { describe, expect, it } from "vitest";
import { productView, STATUS_DEFINITIONS } from "../server/productView";

const view = (id: string) => {
  const payload = productView(id, "group.controller");
  if ("error" in payload) throw new Error(payload.error);
  return payload;
};

describe("the product view payload", () => {
  it("pairs every figure with the same figure over the whole portfolio", () => {
    const prd04 = view("PRD-04");
    expect(prd04.counts.events.product).toBe(prd04.events.length);
    expect(prd04.counts.events.global).toBeGreaterThan(prd04.counts.events.product);
    expect(prd04.counts.stages.product).toBe(prd04.stages.filter((row) => row.events > 0).length);
    for (const stage of prd04.stages) {
      expect(stage.globalEvents).toBeGreaterThanOrEqual(stage.events);
    }
  });

  it("counts the stages up to the product's event count, so no tab can disagree with another", () => {
    const prd13 = view("PRD-13");
    const summed = prd13.stages.reduce((total, stage) => total + stage.events, 0);
    expect(summed).toBe(prd13.counts.events.product);
  });

  it("states the product's status from its own book rather than from the portfolio", () => {
    expect(view("PRD-04").status?.value).toBe("Posted");
    expect(view("PRD-13").status?.value).toBe("Sample");
    expect(STATUS_DEFINITIONS.map((row) => row.value)).toEqual(["Posted", "Sample", "Design only"]);
  });

  it("counts the 67 control gates from the enumerated rows, not from a headline total", () => {
    const all = view("ALL");
    const enumerated = all.dashboards.gates.groups.reduce((total, group) => total + group.gates.length, 0);
    expect(enumerated).toBe(all.dashboards.gates.enumerated);
    expect(all.dashboards.gates.passed + all.dashboards.gates.failed).toBe(enumerated);
    expect(enumerated).toBe(67);
  });

  it("says plainly what the data cannot answer, and never returns an empty list of caveats", () => {
    const prd13 = view("PRD-13");
    expect(prd13.missing.length).toBeGreaterThan(0);
    expect(prd13.missing.join(" ")).toMatch(/sample|portfolio|grain/i);
    expect(prd13.dashboards.breaks.grain).toMatch(/portfolio/i);
  });

  it("refuses a product outside the actor's scope instead of blanking it", () => {
    // PRD-23 sits in Capital Markets, which the retail analyst's role does not carry.
    const denied = productView("PRD-23", "analyst.demo");
    expect("error" in denied && denied.status === 403).toBe(true);
  });

  it("answers a product the registry does not carry with a 404 rather than an empty product", () => {
    const missing = productView("PRD-99", "group.controller");
    expect("error" in missing && missing.status).toBe(404);
  });

  it("carries the provenance the drawer prints, and the layer chips' event ids resolve to real events", () => {
    const prd05 = view("PRD-05");
    expect(prd05.provenance.snapshot.length).toBeGreaterThan(0);
    const ids = new Set(prd05.events.map((event) => event.evtId));
    for (const band of prd05.layers) {
      for (const chip of band.chips) {
        expect(chip.events).toBe(chip.evtIds.length);
        for (const id of chip.evtIds) expect(ids.has(id)).toBe(true);
      }
    }
  });
});
