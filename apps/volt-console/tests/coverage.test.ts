import { describe, expect, it } from "vitest";
import { clipForSynthesis, coverageGate, coverageReport, rareTerms, synthesisTargetWords } from "../shared/coverage";

const phase = (key: string, text: string) => ({ key, label: key.toUpperCase(), text });

describe("rareTerms", () => {
  it("keeps the distinctive words and drops the scaffolding", () => {
    const terms = rareTerms("The payables team should reconcile the supplier ledger against the general ledger, because the supplier ledger is where disputes appear.");
    expect(terms).toContain("payables");
    expect(terms).toContain("supplier");
    expect(terms).toContain("ledger");
    expect(terms).not.toContain("the");
    expect(terms).not.toContain("should");
    expect(terms).not.toContain("because");
  });

  it("puts the most repeated term first and caps the list", () => {
    const terms = rareTerms("escalation escalation escalation invoice invoice credit", 2);
    expect(terms).toEqual(["escalation", "invoice"]);
  });

  it("treats a figure as a term, so a lost number counts as lost evidence", () => {
    expect(rareTerms("saving of 1,240 hours and 38% of effort")).toEqual(expect.arrayContaining(["1,240"]));
  });

  it("is empty for text with nothing distinctive", () => {
    expect(rareTerms("the and of to in a")).toEqual([]);
  });
});

describe("coverageReport", () => {
  const sections = [
    phase("capacity", "The capacity model needs 1,240 released hours from the payables team, with escalation rules owned by the controller."),
    phase("controls", "Segregation of duties and the supplier master remain human controls, signed quarterly."),
  ];

  it("scores each phase by how many of its own terms survived into the draft", () => {
    const draft = "The capacity model needs 1,240 released hours from payables, with escalation owned by the controller. Segregation of duties and the supplier master remain human controls, signed quarterly.";
    const report = coverageReport(sections, draft);
    expect(report.rows).toHaveLength(2);
    // The design target, not perfection: a synthesis that carries most of each phase's vocabulary is doing its job.
    expect(report.rate).toBeGreaterThanOrEqual(0.9);
    expect(report.rows.every((r) => (r.rate ?? 1) >= 0.75)).toBe(true);
    expect(report.total).toBeGreaterThan(4);
  });

  it("falls when a phase is summarised away, and names what went missing", () => {
    const draft = "Capacity: 1,240 hours released.";
    const report = coverageReport(sections, draft);
    const controls = report.rows.find((r) => r.key === "controls")!;
    expect(controls.rate).toBeLessThan(0.5);
    expect(controls.missing).toContain("segregation");
    expect(report.rate).toBeGreaterThan(0);
    expect(report.rate).toBeLessThan(1);
  });

  it("ignores a phase with nothing distinctive rather than scoring it as a failure", () => {
    const report = coverageReport([phase("empty", "the and of to")], "anything");
    expect(report.rows[0].rate).toBeNull();
    expect(report.rate).toBe(1);
  });
});

describe("coverageGate", () => {
  const sections = [phase("controls", "Segregation of duties and the supplier master remain human controls.")];

  it("passes when the phases are traceable in the draft", () => {
    const gate = coverageGate(coverageReport(sections, "Segregation of duties and the supplier master stay human."));
    expect(gate?.pass).toBe(true);
    expect(gate?.id).toBe("G8");
    expect(gate?.name).toBe("Coverage");
  });

  it("fails and names the phase and the terms it lost", () => {
    const gate = coverageGate(coverageReport(sections, "Controls stay human."));
    expect(gate?.pass).toBe(false);
    expect(gate?.detail).toMatch(/controls/i);
    expect(gate?.detail).toMatch(/segregation|supplier/);
  });

  it("does not gate when nothing distinctive was produced", () => {
    expect(coverageGate(coverageReport([phase("x", "the of and")], "draft"))).toBeNull();
  });
});

describe("clipForSynthesis", () => {
  it("passes short text through untouched", () => {
    const got = clipForSynthesis("a short output", 100);
    expect(got.text).toBe("a short output");
    expect(got.truncated).toBe(false);
  });

  it("cuts at a word boundary and says how much it dropped", () => {
    const got = clipForSynthesis("alpha beta gamma delta", 12);
    expect(got.truncated).toBe(true);
    expect(got.text).toBe("alpha beta");
    expect(got.omitted).toBeGreaterThan(0);
  });
});

describe("synthesisTargetWords", () => {
  it("scales with the material and stays inside sane bounds", () => {
    expect(synthesisTargetWords(1_000)).toBe(2_500);
    expect(synthesisTargetWords(20_000)).toBe(6_000);
    expect(synthesisTargetWords(200_000)).toBe(8_000);
  });
});
