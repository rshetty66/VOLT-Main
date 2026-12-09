/** Tab [03] 3D layer map (wireframes v4): one lineage path through six tiers, values from the Databricks snapshot. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LayerMapView, coaSplit, pathLog, spots, targets } from "../src/components/FimLayerMap";
import type { Overview } from "../src/components/FimWorkbench";
import type { Flow } from "../src/components/FimTrace";
import fimPillar from "../src/components/FimPillar.tsx?raw";

const snap = JSON.parse(readFileSync(join(__dirname, "../server/knowledge/finance/finance.json"), "utf8"));
const flows: Flow[] = snap.lineage.flows;
const overview: Overview = {
  generated: snap.generated, catalog: snap.catalog,
  journals: { count: snap.lineage.journals, lines: snap.lineage.lines, outside_lineage: snap.lineage.journals_outside_lineage },
  taxonomy: { fim_lines: snap.lineage.taxonomy, fim_lines_in_use: snap.lineage.fprs, rules: snap.lineage.rules },
  gates: { passed: 67, total: 67 },
};
const VENDORS = /temenos|tsys|murex|peoplesoft|obiee|calypso|oracle|sap\b/i;

describe("layer map data", () => {
  const top = targets(flows)[0];
  it("offers the largest flows first", () => {
    const t = targets(flows);
    expect(t.length).toBe(15);
    expect(t[0].journals).toBe(Math.max(...flows.map((f) => f.journals)));
  });
  it("puts one spot on each of the six tiers, source to reporting, from the flow's own fields", () => {
    const s = spots(top);
    expect(s.map((x) => x.stage)).toEqual(["src", "land", "fsdf", "hub", "gl", "mis"]);
    expect(s[3].detail).toBe(`Dr ${top.rule_dr} / Cr ${top.rule_cr}`);
    expect(s[4].title).toBe(`GL ${top.account}`);
    expect(s[5].title).toBe(top.fs_line);
  });
  it("counts thin GL accounts against thick sub-ledger keys", () => {
    const c = coaSplit(flows);
    expect(c.accounts).toBe(new Set(flows.map((f) => f.account)).size);
    expect(c.keys).toBeGreaterThan(c.accounts);
  });
  it("logs a hand-off per hop and never names a vendor", () => {
    for (const f of targets(flows)) {
      const log = pathLog(f, overview);
      expect(log).toHaveLength(6);
      for (const l of log) expect(l.text).not.toMatch(VENDORS);
    }
  });
});

describe("layer map view", () => {
  const html = renderToStaticMarkup(<LayerMapView flows={flows} overview={overview} onOpenTrace={() => {}} />);
  it("draws six planes, six lit spots and the inspector", () => {
    expect(html.match(/class="lm-face"/g)).toHaveLength(6);
    expect(html.match(/class="lm-spot on"/g)).toHaveLength(6);
    expect(html).toContain("Drilldown spot #6");
    expect(html).toContain("67/67 PASS");
    expect(html).toContain("Open lineage trace");
  });
  it("shows no vendor names", () => expect(html).not.toMatch(VENDORS));
  it("is a view in tab [03]", () => expect(fimPillar).toMatch(/\["layers", "3D layer map"\]/));
});
