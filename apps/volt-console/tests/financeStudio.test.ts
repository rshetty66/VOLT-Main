import { describe, expect, it } from "vitest";
import { financeReady, financeSnapshot } from "../server/finance.js";

/**
 * The Finance Studio renders whatever the snapshot says, so the snapshot itself
 * has to be right. These assertions are the promises the screen makes to a
 * reader: every figure comes from a query, every gate set is present, and the
 * one journal outside the taxonomy is explained rather than ignored.
 */
describe("finance snapshot", () => {
  it("is loaded from the file the console ships", () => {
    expect(financeReady()).toBe(true);
    expect(financeSnapshot()).not.toBeNull();
  });

  it("classifies every product in the master", () => {
    const s = financeSnapshot()!;
    expect(s.coverage.rows).toHaveLength(s.coverage.products_total);
    expect(s.coverage.posted + s.coverage.uninstantiated).toBe(s.coverage.products_total);
    s.coverage.rows.forEach((row) => {
      expect(["POSTED", "NO_INSTRUMENTS"]).toContain(row.status);
      expect(row.note.length).toBeGreaterThan(0);
    });
  });

  it("carries every gate set and no failing gate", () => {
    const s = financeSnapshot()!;
    const all = [
      ...s.r2r.gates,
      ...s.coverage.gates,
      ...s.events.gates,
      ...s.fx.gates,
      ...s.close.gates,
      ...s.gaap.gates,
    ];
    expect(all.length).toBeGreaterThan(40);
    expect(all.filter((g) => g.status !== "PASS")).toEqual([]);
    expect(s.r2r.gates.length).toBeGreaterThan(14);
  });

  it("reconciles FX to a rounding-level residual", () => {
    const s = financeSnapshot()!;
    expect(s.fx.currencies).toBeGreaterThan(1);
    expect(s.fx.lines).toBeGreaterThan(0);
    // Rounding across tens of thousands of FX lines leaves a few units; anything above 0.01% of the
    // currency's translation difference is a real break, not rounding.
    const rounding = (difference: number) => Math.max(1, Math.abs(difference) * 0.0001);
    expect(Math.abs(s.fx.residual)).toBeLessThanOrEqual(s.fx.by_currency.reduce((t, c) => t + rounding(c.difference), 0));
    s.fx.by_currency.forEach((c) => {
      expect(Math.abs(c.residual)).toBeLessThanOrEqual(rounding(c.difference));
      expect(c.volt_rate).toBeGreaterThan(0);
      expect(c.consol_rate).toBeGreaterThan(0);
    });
  });

  it("traces every flow to a FIM line and an account", () => {
    const s = financeSnapshot()!;
    expect(s.lineage.flows.length).toBeGreaterThan(500);
    s.lineage.flows.forEach((f) => {
      expect(f.fpr).toMatch(/^FPR-/);
      expect(f.account).toMatch(/^[0-9]{6}$/);
      expect(f.domain.length).toBeGreaterThan(0);
      expect(f.journals).toBeGreaterThan(0);
    });
  });

  it("explains anything outside the taxonomy", () => {
    const s = financeSnapshot()!;
    if (s.lineage.journals_outside_lineage > 0) {
      expect(s.events.gaps.length).toBeGreaterThan(0);
      s.events.gaps.forEach((gap) => expect(gap.reason.length).toBeGreaterThan(10));
    } else {
      expect(s.events.gaps).toEqual([]);
    }
  });

  it("states the consolidation bridge arithmetically", () => {
    const s = financeSnapshot()!;
    const latest = s.close.runs[s.close.runs.length - 1];
    expect(latest).toBeDefined();
    expect(latest.post).toBeCloseTo(latest.pre - Math.abs(latest.elim), 0);
  });
});
