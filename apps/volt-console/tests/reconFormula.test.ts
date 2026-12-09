/**
 * The pattern formulas, exercised without a warehouse or a workbook.
 *
 * What matters: every pattern the inventory actually uses has an arithmetic, the arithmetic is
 * written in the row's own side names rather than in A and B, an unknown code falls back to a formula
 * that claims nothing, and no formula is invented as a number.
 */
import { describe, expect, it } from "vitest";
import { knownPatterns, reconFormula } from "../src/reconFormula";

const row = (overrides: Record<string, string> = {}) => ({
  agent_pattern: "BAL",
  pattern_name: "Balance substantiation",
  side_a_source: "General ledger account balances",
  side_b_compared_to: "Subledger and source system balances",
  match_grain_key: "Account x period",
  default_tolerance_approach: "Zero unless the row states a threshold",
  ...overrides,
});

describe("reconFormula", () => {
  it("covers every pattern the inventory uses", () => {
    // the nine codes in knowledge/taxonomy/recon_variance.json
    for (const code of ["MAP", "TXN", "BAL", "TIE", "ZERO", "RCALC", "RF", "CTL", "POS"]) {
      const formula = reconFormula(row({ agent_pattern: code }));
      expect(formula.formula.length).toBeGreaterThan(10);
      expect(formula.pass.length).toBeGreaterThan(5);
      expect(formula.name.length).toBeGreaterThan(3);
    }
    expect(knownPatterns()).toHaveLength(9);
  });

  it("writes the row's own sides and grain key into the formula", () => {
    const formula = reconFormula(row());
    expect(formula.formula).toBe("difference = ΣA − ΣB");
    expect(formula.inWords).toContain("General ledger account balances");
    expect(formula.inWords).toContain("Subledger and source system balances");
    expect(formula.inWords).toContain("Account x period");
  });

  it("distinguishes a count of rows from a difference of values", () => {
    expect(reconFormula(row({ agent_pattern: "TXN" })).counts).toBe(true);
    expect(reconFormula(row({ agent_pattern: "BAL" })).counts).toBe(false);
  });

  it("falls back to a formula that claims nothing for an unknown code", () => {
    const formula = reconFormula(row({ agent_pattern: "ZZZ", pattern_name: "" }));
    expect(formula.pattern).toBe("ZZZ");
    expect(formula.formula).toContain("compared with");
    expect(formula.pass).toContain("does not infer");
  });

  it("names an absent side instead of leaving a gap in the sentence", () => {
    const formula = reconFormula({ agent_pattern: "TXN" });
    expect(formula.inWords).toContain("side A");
    expect(formula.inWords).toContain("side B");
    expect(formula.inWords).toContain("the grain key");
  });

  it("carries no operand values, because it supplies none", () => {
    for (const pattern of knownPatterns()) {
      // no figure appears in an arithmetic: every operand is a name
      expect(pattern.formula).not.toMatch(/\d/);
      // a pass condition may name its target ("residual = 0") but no measured figure
      const digits = pattern.pass.match(/\d+/g) ?? [];
      for (const digit of digits) expect(digit).toBe("0");
    }
  });
});
