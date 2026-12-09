import { describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import express from "express";
import { closeCalendar, closeStage, taxonomyFacets, taxonomyRouter, taxonomySnapshot, varianceStage } from "../server/taxonomy";

/**
 * The reconciliation and variance taxonomy, and the close calendar derived from it.
 * The contract: every row of the workbook reaches the screen with its tower, category,
 * pattern and priority intact, and a row lands on exactly one close day.
 */
const snapshot = taxonomySnapshot()!;

describe("taxonomy snapshot", () => {
  it("loads the whole workbook", () => {
    expect(snapshot.counts.reconciliations).toBe(snapshot.reconciliations.length);
    expect(snapshot.counts.variances).toBe(snapshot.variances.length);
    expect(snapshot.counts.attestations).toBe(snapshot.attestations.length);
    expect(snapshot.counts.reconciliations).toBeGreaterThan(300);
    expect(snapshot.counts.variances).toBeGreaterThan(130);
    expect(snapshot.counts.processes).toBeGreaterThan(100);
    expect(snapshot.counts.sources).toBeGreaterThan(20);
    expect(snapshot.warnings).toEqual([]);
  });

  it("keeps every tower's count equal to the rows it holds", () => {
    const byTower = new Map<string, number>();
    for (const row of snapshot.reconciliations) byTower.set(row.tower_code, (byTower.get(row.tower_code) ?? 0) + 1);
    for (const tower of snapshot.towers) {
      expect(`${tower.code}:${tower.reconciliations}`).toBe(`${tower.code}:${byTower.get(tower.code) ?? 0}`);
    }
    const summed = snapshot.towers.reduce((n, t) => n + t.reconciliations, 0);
    expect(summed).toBe(snapshot.counts.reconciliations);
  });

  it("gives every reconciliation an id, a tower, a category, a pattern and a priority", () => {
    const categories = new Set(Object.keys(snapshot.categories));
    const towers = new Set(snapshot.towers.map((t) => t.code));
    const ids = new Set<string>();
    for (const row of snapshot.reconciliations) {
      expect(row.rec_id).toMatch(/^REC-[A-Z0-9]+-\d{3}$/);
      expect(ids.has(row.rec_id)).toBe(false);
      ids.add(row.rec_id);
      expect(towers.has(row.tower_code)).toBe(true);
      expect(categories.has(row.category)).toBe(true);
      expect(row.agent_pattern.length).toBeGreaterThan(0);
      expect(["P1", "P2", "P3"]).toContain(row.priority);
      expect(row.basis).toMatch(/^(REG|STD|IND)$/);
    }
  });

  it("gives every variance a type, a basis and a method", () => {
    const types = new Set(Object.keys(snapshot.varianceTypes));
    for (const row of snapshot.variances) {
      expect(row.var_id).toMatch(/^VAR-[A-Z0-9]+-\d{3}$/);
      expect(types.has(row.variance_type)).toBe(true);
      expect(row.basis).toMatch(/^(REG|STD|IND)$/);
      expect(row.decomposition_method.length).toBeGreaterThan(0);
    }
  });

  it("carries the certification cascade with its citation counts", () => {
    const levels = new Set(snapshot.attestations.map((a) => a.cascade_level));
    expect(levels.size).toBeGreaterThan(2);
    for (const row of snapshot.attestations) {
      expect(row.att_id).toMatch(/^ATT-\d{2}$/);
      expect((row as { recons_citing: number; variances_citing: number }).recons_citing + (row as { recons_citing: number; variances_citing: number }).variances_citing).toBeGreaterThanOrEqual(0);
    }
  });

  it("offers facets built from the rows, not from a list", () => {
    const facets = taxonomyFacets(snapshot);
    expect(facets.towers.length).toBe(snapshot.counts.towers);
    expect(facets.categories.length).toBe(snapshot.counts.categories);
    expect(facets.priorities).toEqual(["P1", "P2", "P3"]);
    for (const tower of facets.towers) expect(snapshot.towers.some((t) => t.code === tower)).toBe(true);
  });
});

describe("closeStage", () => {
  it("keeps continuous controls off the close calendar entirely", () => {
    expect(closeStage({ category: "Balance substantiation", frequency: "Daily" }).stage).toBe("BD0");
    expect(closeStage({ category: "Transaction matching", frequency: "Weekly" }).stage).toBe("BD0");
    expect(closeStage({ category: "Transaction matching", frequency: "Per payment run" }).stage).toBe("BD0");
  });

  it("clears interfaces and matching at BD1", () => {
    expect(closeStage({ category: "Interface and data completeness" }).stage).toBe("BD1");
    expect(closeStage({ category: "Transaction matching" }).stage).toBe("BD1");
    expect(closeStage({ category: "Position and holdings", frequency: "Monthly" }).stage).toBe("BD1");
  });

  it("ties balances and subledgers out at BD2", () => {
    expect(closeStage({ category: "Subledger to GL" }).stage).toBe("BD2");
    expect(closeStage({ category: "Recalculation" }).stage).toBe("BD2");
    expect(closeStage({ category: "Reference and master data" }).stage).toBe("BD2");
  });

  it("settles intercompany and tax at BD3", () => {
    expect(closeStage({ category: "Intercompany and eliminations" }).stage).toBe("BD3");
    expect(closeStage({ category: "Recalculation", tower_code: "TAX" }).stage).toBe("BD3");
    expect(closeStage({ category: "Roll-forward" }).stage).toBe("BD3");
  });

  it("leaves returns, disclosures and anything else to the last days", () => {
    expect(closeStage({ category: "Regulatory return reconciliation" }).stage).toBe("BD6");
    expect(closeStage({ category: "Report and disclosure tie-out" }).stage).toBe("BD6");
    expect(closeStage({ category: "Something new" }).stage).toBe("BD4");
  });

  it("states why, so a reader can argue with the rule", () => {
    for (const category of Object.keys(snapshot.categories)) {
      const placed = closeStage({ category });
      expect(placed.why.length).toBeGreaterThan(20);
      expect(placed.day).toMatch(/^Business day \d$/);
    }
  });
});

describe("varianceStage", () => {
  it("puts what leaves the group last", () => {
    expect(varianceStage({ audience: "CFO, Executive Committee, Board" }).stage).toBe("BD7");
    expect(varianceStage({ audience: "Disclosure Committee" }).stage).toBe("BD7");
    expect(varianceStage({ audience: "ALCO, OSFI" }).stage).toBe("BD7");
  });

  it("reads the audience to place group review and controller analysis", () => {
    expect(varianceStage({ audience: "CFO" }).stage).toBe("BD5");
    expect(varianceStage({ audience: "Valuation committee" }).stage).toBe("BD5");
    expect(varianceStage({ audience: "Desk heads, Product Control" }).stage).toBe("BD4");
    expect(varianceStage({ audience: "Desk heads", frequency: "Daily" }).stage).toBe("BD0");
  });

  it("states why for every audience in the workbook", () => {
    for (const row of snapshot.variances) {
      const placed = varianceStage(row);
      expect(placed.why.length).toBeGreaterThan(20);
      expect(placed.day).toMatch(/^Business day \d$/);
    }
  });
});

describe("closeCalendar", () => {
  it("fills every close day from one inventory or the other", () => {
    for (const stage of calendar.stages) {
      expect(stage.reconciliations + stage.variances).toBeGreaterThan(0);
    }
  });

  const calendar = closeCalendar(snapshot);

  it("puts every reconciliation on exactly one close day", () => {
    const placed = calendar.stages.reduce((n, s) => n + s.reconciliations, 0);
    expect(placed).toBe(snapshot.counts.reconciliations);
    const variances = calendar.stages.reduce((n, s) => n + s.variances, 0);
    expect(variances).toBe(snapshot.counts.variances);
  });

  it("keeps the P1 count it reports", () => {
    const p1 = calendar.stages.reduce((n, s) => n + s.p1, 0);
    expect(p1).toBe(snapshot.reconciliations.filter((r) => r.priority === "P1").length);
  });

  it("explains each close day instead of leaving an empty column", () => {
    for (const stage of calendar.stages) {
      expect(stage.note.length).toBeGreaterThan(20);
      expect(stage.day.length).toBeGreaterThan(3);
    }
  });

  it("marks itself proposed and states the rule", () => {
    expect(calendar.proposed).toBe(true);
    expect(calendar.rule.length).toBeGreaterThan(30);
    expect(calendar.stages.map((s) => s.stage)).toEqual(["BD0", "BD1", "BD2", "BD3", "BD4", "BD5", "BD6", "BD7"]);
  });
});

describe("taxonomy routes", () => {
  const withServer = async (run: (base: string) => Promise<void>) => {
    const app = express();
    app.use("/api/taxonomy", taxonomyRouter());
    const server = app.listen(0);
    const { port } = server.address() as AddressInfo;
    try {
      await run(`http://127.0.0.1:${port}`);
    } finally {
      server.close();
    }
  };

  it("serves the counts, facets and calendar", async () => {
    await withServer(async (base) => {
      const response = await fetch(`${base}/api/taxonomy/recon-variance`);
      expect(response.status).toBe(200);
      const body = (await response.json()) as { counts: { reconciliations: number }; calendar: { stages: unknown[] }; facets: { towers: string[] } };
      expect(body.counts.reconciliations).toBe(snapshot.counts.reconciliations);
      expect(body.calendar.stages.length).toBe(8);
      expect(body.facets.towers.length).toBe(snapshot.counts.towers);
    });
  });

  it("filters the reconciliation inventory by tower and priority", async () => {
    await withServer(async (base) => {
      const all = (await (await fetch(`${base}/api/taxonomy/reconciliations?tower=R2R`)).json()) as { total: number };
      const p1 = (await (await fetch(`${base}/api/taxonomy/reconciliations?tower=R2R&priority=P1`)).json()) as { total: number };
      expect(all.total).toBe(snapshot.towers.find((t) => t.code === "R2R")!.reconciliations);
      expect(p1.total).toBeLessThanOrEqual(all.total);
      expect(p1.total).toBe(snapshot.reconciliations.filter((r) => r.tower_code === "R2R" && r.priority === "P1").length);
    });
  });

  it("accepts a tower by name as well as by code", async () => {
    await withServer(async (base) => {
      // The screen knows a process area by name ("Record to Report"); the workbook's code column is
      // R2R. Filtering on the code alone answered nothing for a caller holding only the name.
      const byCode = (await (await fetch(`${base}/api/taxonomy/reconciliations?tower=R2R`)).json()) as { total: number };
      const byName = (await (await fetch(`${base}/api/taxonomy/reconciliations?tower=${encodeURIComponent("Record to Report")}`)).json()) as { total: number };
      expect(byName.total).toBe(byCode.total);
      expect(byName.total).toBeGreaterThan(0);
    });
  });

  it("names the first-line owner the workbook actually carries", () => {
    // the column is "1st_line_owner"; a type that spells it otherwise reads undefined at run time
    expect(snapshot.reconciliations[0]["1st_line_owner"]).toBeTruthy();
  });

  it("filters the variance inventory by type", async () => {
    await withServer(async (base) => {
      const type = Object.keys(snapshot.varianceTypes)[0];
      const body = (await (await fetch(`${base}/api/taxonomy/variances?type=${encodeURIComponent(type)}`)).json()) as { total: number };
      expect(body.total).toBe(snapshot.varianceTypes[type]);
    });
  });

  it("serves the cascade and the regulatory sources", async () => {
    await withServer(async (base) => {
      const attestations = (await (await fetch(`${base}/api/taxonomy/attestations`)).json()) as { total: number };
      const sources = (await (await fetch(`${base}/api/taxonomy/sources`)).json()) as { total: number };
      expect(attestations.total).toBe(snapshot.counts.attestations);
      expect(sources.total).toBe(snapshot.counts.sources);
    });
  });
});
