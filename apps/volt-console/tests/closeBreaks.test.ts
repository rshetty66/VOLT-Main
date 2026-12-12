/**
 * Close > Breaks and Variance, from the refreshed Databricks snapshot and from small hand-made cases.
 * What matters: any FX residual is a break (no tolerance), conflicting gap counts are flagged not hidden,
 * the headline carries the value, and the bridge adds up.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { breakRegister, breaksHeadline, bridge, eliminationOutliers, varianceHeadline, type BreakSource, type CloseRun } from "../shared/closeBreaks";
import { reconcilePrompt } from "../src/components/CloseBreaks";
import { variancePrompt } from "../src/components/CloseVariance";

const snap = JSON.parse(fs.readFileSync(path.join(__dirname, "../server/knowledge/finance/finance.json"), "utf8")) as BreakSource;
const gate = (status = "PASS") => ({ gate: "g", status, detail: "0 offending rows" });
const base = (over: Partial<BreakSource> = {}): BreakSource => ({
  generated: "t",
  fx: { difference: 0, explained: 0, residual: 0, by_currency: [], by_entity: [], gates: [gate()] },
  lineage: { journals_outside_lineage: 0 },
  events: { gaps: [], gates: [gate()] },
  close: { runs: [], tasks: [], gates: [gate()] },
  coverage: { gates: [gate()] }, gaap: { gates: [gate()] }, r2r: { gates: [gate()] },
  ...over,
});

describe("break register on the snapshot", () => {
  const reg = breakRegister(snap);
  it("lists the USD and GBP residuals as open breaks, largest first", () => {
    const fx = reg.items.filter((b) => b.kind === "fx");
    expect(fx.map((b) => b.id)).toEqual(["FX-USD", "FX-GBP"]);
    expect(fx[0].unexplained).toBe(2);
    expect(fx[1].unexplained).toBe(-1);
    expect(reg.fx.gross).toBe(3);
  });
  it("lists the journal outside lineage and flags the conflicting gap table", () => {
    expect(reg.items.find((b) => b.id === "LIN-OUT")?.where).toContain("1 journal");
    const gap = reg.items.find((b) => b.id === "RULE-GAP")!;
    expect(gap.status).toBe("check");
    expect(gap.cause).toContain("out of date");
  });
  it("says the FX gates pass with a residual present, and counts every gate", () => {
    expect(reg.gates.total).toBe(67);
    expect(reg.gates.fxPassWithResidual).toBe(true);
  });
  it("leads the headline with the value", () => {
    expect(reg.headline).toBe("The ledger ties except CA$3 of FX translation residual and one journal outside lineage: all must clear before controller sign-off.");
  });
  it("never reads the synthetic break table", () => {
    expect(JSON.stringify(reg)).not.toContain("fact_recon_break");
  });
});

describe("break register rules", () => {
  it("treats a one-dollar residual as a break", () => {
    const reg = breakRegister(base({ fx: { difference: -10, explained: -11, residual: 1, by_currency: [{ currency: "EUR", lines: 1, functional: 1, expected: 1, actual: 1, difference: -10, explained: -11, residual: 1 }], by_entity: [], gates: [gate()] } }));
    expect(reg.items).toHaveLength(1);
    expect(reg.items[0].status).toBe("open");
  });
  it("names the entity when one carries the residual", () => {
    const reg = breakRegister(base({ fx: { difference: 5, explained: 3, residual: 2, by_currency: [{ currency: "USD", lines: 2, functional: 1, expected: 1, actual: 1, difference: 5, explained: 3, residual: 2 }], by_entity: [{ entity: "E020", currency: "USD", lines: 1, difference: 5, explained: 3, residual: 2 }], gates: [gate()] } }));
    expect(reg.items[0].cause).toContain("E020");
  });
  it("adds failed gates and open close tasks", () => {
    const reg = breakRegister(base({ close: { runs: [], tasks: [{ stage: "BD7", tasks: 3, complete: 2 }], gates: [gate("FAIL")] } }));
    expect(reg.items.map((b) => b.kind)).toEqual(["gate", "close-task"]);
  });
  it("says the ledger ties when nothing is open", () => {
    expect(breakRegister(base()).headline).toBe("The ledger ties: no break is open.");
    expect(breaksHeadline(0, 0, 0, 1)).toContain("close tasks");
  });
  it("puts the check SQL in the agent prompt and forbids posting", () => {
    const p = reconcilePrompt(breakRegister(snap).items[0]);
    expect(p).toContain("v_fx_reconciliation");
    expect(p).toContain("never post");
  });
});

describe("variance", () => {
  const runs = (snap as unknown as { close: { runs: CloseRun[] } }).close.runs;
  it("bridges Nov to Dec 2026 exactly", () => {
    const b = bridge(runs[runs.length - 2], runs[runs.length - 1]);
    expect(b.move).toBe(124924);
    expect(b.entity + b.elim).toBe(b.move);
    expect(varianceHeadline(b)).toBe("The consolidated balance fell CA$124,924 (5.2%) in Dec 2026 against Nov: entity balances drove almost all of it, eliminations held steady.");
  });
  it("flags the Jan 2025 eliminations as an outlier", () => {
    expect(eliminationOutliers(runs)).toEqual(["2025-01"]);
  });
  it("tells the agent there is no plan table", () => {
    expect(variancePrompt(runs[0], runs[1], [])).toContain("no plan or forecast table");
  });
});
