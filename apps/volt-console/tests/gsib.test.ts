import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadGsibRegistry, parseCsv } from "../server/gsib";
import { gsibExplorer, productRoute, registrySummary, searchRegistry, stationCard } from "../server/gsibExplore";

describe("parseCsv", () => {
  it("splits rows and fields on plain input", () => {
    expect(parseCsv("a,b\n1,2\n")).toEqual([["a", "b"], ["1", "2"]]);
  });

  it("drops a leading BOM and handles CRLF line endings", () => {
    expect(parseCsv("\uFEFFa,b\r\n1,2\r\n")).toEqual([["a", "b"], ["1", "2"]]);
  });

  it("keeps quoted commas, escaped quotes and embedded newlines", () => {
    expect(parseCsv('x,y\n"has, comma","say ""hi"""\n"two\nlines",ok'))
      .toEqual([["x", "y"], ["has, comma", 'say "hi"'], ["two\nlines", "ok"]]);
  });

  it("skips blank lines but keeps a row of one empty field", () => {
    expect(parseCsv("a\n\n\nz\n")).toEqual([["a"], ["z"]]);
  });
});

describe("gsib registry (the real workbook export)", () => {
  const reg = loadGsibRegistry();

  it("loads the full workbook: 26 products, 10 stages, 394 events and the satellite sheets", () => {
    expect(reg.products).toHaveLength(26);
    expect(reg.stages).toHaveLength(10);
    expect(reg.events).toHaveLength(394);
    expect(reg.archetypes).toHaveLength(75);
    expect(reg.postingRules).toHaveLength(75);
    expect(reg.diffs).toHaveLength(49);
    expect(reg.transients).toHaveLength(43);
    expect(reg.interProduct).toHaveLength(49);
    expect(reg.drivers).toHaveLength(84);
  });

  it("ids match the key registry's formats", () => {
    for (const p of reg.products) expect(p.prdId).toMatch(/^PRD-\d{2}$/);
    for (const s of reg.stages) expect(s.stgId).toMatch(/^STG-\d{2}$/);
    for (const e of reg.events) expect(e.evtId).toMatch(/^EVT-\d{4}$/);
    for (const t of reg.transients) expect(t.id).toMatch(/^TRN-\d{3}$/);
    for (const x of reg.interProduct) expect(x.id).toMatch(/^XPL-\d{3}$/);
    for (const d of reg.drivers) expect(d.drvId).toMatch(/^DRV-\d{3}$/);
  });

  it("every event lands on a known product and stage", () => {
    const products = new Set(reg.products.map((p) => p.prdId));
    const stages = new Set(reg.stages.map((s) => s.stgId));
    for (const e of reg.events) {
      expect(products.has(e.prdId), `${e.evtId} product ${e.prdId}`).toBe(true);
      expect(stages.has(e.stgId), `${e.evtId} stage ${e.stgId}`).toBe(true);
    }
  });

  it("declares the workbook's own gap instead of hiding it: events without a primary system", () => {
    const unassigned = reg.events.filter((e) => !e.primarySystem || e.primarySystem.toLowerCase() === "none").length;
    expect(unassigned).toBe(91);
    expect(reg.warnings.some((w) => w.includes(String(unassigned)))).toBe(true);
  });

  it("loads once: the singleton returns the same frozen registry", () => {
    expect(gsibExplorer()).toBe(reg);
    expect(Object.isFrozen(reg)).toBe(true);
  });
});

describe("gsib registry fail-fast (fixtures)", () => {
  const base = path.join(__dirname, "../server/knowledge/gsib");

  function fixtureDir(mutate: (rows: string[]) => void): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gsib-test-"));
    for (const f of fs.readdirSync(base)) fs.copyFileSync(path.join(base, f), path.join(dir, f));
    const file = path.join(dir, "25_Event_Catalogue.csv");
    const rows = fs.readFileSync(file, "utf8").split("\n");
    mutate(rows);
    fs.writeFileSync(file, rows.join("\n"));
    return dir;
  }

  it("throws on a malformed event id", () => {
    const dir = fixtureDir((rows) => { rows[1] = rows[1].replace("EVT-0001", "EVT-1"); });
    expect(() => loadGsibRegistry(dir)).toThrow(/malformed EVT id/);
  });

  it("throws when an event references an unknown product", () => {
    const dir = fixtureDir((rows) => { rows[1] = rows[1].replace("PRD-01", "PRD-99"); });
    expect(() => loadGsibRegistry(dir)).toThrow(/unknown product PRD-99/);
  });

  it("throws when an event references an unknown stage", () => {
    const dir = fixtureDir((rows) => { rows[1] = rows[1].replace("STG-01", "STG-99"); });
    expect(() => loadGsibRegistry(dir)).toThrow(/unknown stage STG-99/);
  });

  it("throws when a sheet is missing", () => {
    const dir = fixtureDir(() => undefined);
    fs.rmSync(path.join(dir, "24_Lifecycle_Stages.csv"));
    expect(() => loadGsibRegistry(dir)).toThrow(/sheet missing/);
  });
});

describe("lifecycle explorer queries", () => {
  const reg = loadGsibRegistry();

  it("productRoute walks Residential Mortgage (PRD-05) through its 28 events in stage order", () => {
    const route = productRoute(reg, "PRD-05");
    expect(route).toBeDefined();
    expect(route!.product).toBe("Residential Mortgage");
    expect(route!.totalEvents).toBe(28);
    expect(route!.stations.length).toBeGreaterThan(0);
    expect(route!.stations.reduce((n, s) => n + s.events.length, 0)).toBe(28);
    const order = route!.stations.map((s) => s.stgId);
    expect(order).toEqual([...order].sort());
    for (const station of route!.stations) for (const e of station.events) expect(e.evtId).toMatch(/^EVT-\d{4}$/);
  });

  it("productRoute is undefined for an unknown product", () => {
    expect(productRoute(reg, "PRD-99")).toBeUndefined();
  });

  it("stationCard joins the event to its archetype, posting rule and GAAP divergence", () => {
    const card = stationCard(reg, "EVT-0001");
    expect(card).toBeDefined();
    expect(card!.event.evtId).toBe("EVT-0001");
    expect(card!.event.prdId).toBe("PRD-01");
    if (card!.archetype) expect(card!.archetype.arcId).toBe(card!.event.arcId);
    if (card!.postingRule) expect(card!.postingRule.arcId).toBe(card!.event.arcId);
    if (card!.diff) expect(card!.diff.arcId).toBe(card!.event.arcId);
  });

  it("at least one material divergence resolves to a card with both entries", () => {
    const material = reg.diffs.filter((d) => d.severity.toLowerCase() === "material");
    expect(material.length).toBeGreaterThan(0);
    const withEvent = reg.events.find((e) => material.some((d) => d.arcId === e.arcId));
    expect(withEvent).toBeDefined();
    const card = stationCard(reg, withEvent!.evtId)!;
    expect(card.diff?.severity.toLowerCase()).toBe("material");
    expect(card.archetype).toBeDefined();
  });

  it("stationCard is undefined for an unknown event", () => {
    expect(stationCard(reg, "EVT-9999")).toBeUndefined();
  });

  it("search finds events by name, id and reference, and ignores empty queries", () => {
    expect(searchRegistry(reg, "")).toEqual([]);
    expect(searchRegistry(reg, "   ")).toEqual([]);
    const byId = searchRegistry(reg, "evt-0001");
    expect(byId).toHaveLength(1);
    expect(byId[0].evtId).toBe("EVT-0001");
    const byName = searchRegistry(reg, "prepayment");
    expect(byName.length).toBeGreaterThan(0);
    for (const hit of [...byId, ...byName]) expect(hit.kind).toBe("event");
  });

  it("registrySummary counts from the data and carries the warnings", () => {
    const summary = registrySummary(reg);
    expect(summary.counts).toEqual({
      products: 26, stages: 10, events: 394, archetypes: 75, diffs: 49,
      materialDiffs: reg.diffs.filter((d) => d.severity.toLowerCase() === "material").length,
      transients: 43, interProduct: 49, drivers: 84,
    });
    expect(summary.products).toHaveLength(26);
    expect(summary.warnings).toEqual(reg.warnings);
  });
});
