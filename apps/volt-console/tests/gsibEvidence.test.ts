import { describe, expect, it } from "vitest";
import {
  controlsEvidence,
  lineageSteps,
  proofStatus,
  reconciliationRows,
  ruleCoverage,
  standardsEvidence,
  type EvidenceCard,
  type EvidenceInput,
} from "../src/gsibEvidence";

const event = {
  evtId: "EVT-0341",
  transactionEvent: "Repo booking / recognition",
  accountingEvent: "Secured borrowing recognised",
  arcId: "REPO",
  klass: "BS-L",
  ifrsVsGaap: "Minor",
  differenceNote: "gross vs net",
  primarySystem: "Murex",
};

const card: EvidenceCard = {
  event: {
    evtId: "EVT-0341",
    arcId: "REPO",
    fprId: "FPR-A041",
    klass: "BS-L",
    initiator: "Bank",
    ifrsEntry: "Dr 110140 / Cr 210110",
    usGaapEntry: "Dr 110140 / Cr 210110",
    ifrsRef: "IFRS 9 3.1.2",
    usGaapRef: "ASC 860",
    ifrsVsGaap: "Minor",
    differenceNote: "gross vs net",
    debitAccount: "110140",
    debitAccountName: "Due from banks",
    creditAccount: "210110",
    creditAccountName: "Repo borrowing",
    drCoa: "110140-1001-P23-BU03",
    crCoa: "210110-1001-P23-BU03",
    consumption: { gl: true, consol: true, stat: true, mgt: true, reg: true, fpa: true, analytics: true, ops: true },
    regReports: "COREP",
    temenos: "n/a",
    sap: "FPSL posting",
    tsys: "n/a",
    murex: "Primary system of record",
    primarySystem: "Murex",
    taxonomy: ["Trading Book Accounting", "Repo", "Securities finance", "Book", "Borrowing", "Repo ledger credit"],
  },
  archetype: { arcId: "REPO", accountingEvent: "Secured borrowing recognised" },
  postingRule: {
    debitAccount: "110140",
    debitAccountName: "Due from banks",
    creditAccount: "210110",
    creditAccountName: "Repo borrowing",
    postingNote: "Illustrative default",
  },
  diff: { severity: "Minor", difference: "gross vs net presentation" },
};

const book = { product: "PRD-23", group: "Fixed Income / Repo", instruments: 120, journals: 48, accounts: 8, fim_lines: 8, status: "POSTED" };

const input = (over: Partial<EvidenceInput> = {}): EvidenceInput => ({
  card,
  event,
  stage: "Booking & Initial Recognition",
  book,
  consumers: ["General ledger", "Regulatory"],
  gates: { passed: 67, total: 67, failing: [] },
  snapshot: { generated: "2026-12-07 14:44", source: "snapshot", liveError: null, outsideFim: 1 },
  ...over,
});

describe("proofStatus", () => {
  it("is verified when the rule exists, the product posts and no gate fails", () => {
    expect(proofStatus({ hasRule: true, bookStatus: "POSTED", failingGates: 0, klass: "BS-L" })).toBe("verified");
  });

  it("is defined when the rule exists but nothing has posted", () => {
    expect(proofStatus({ hasRule: true, bookStatus: "NO_INSTRUMENTS", failingGates: 0, klass: "BS-L" })).toBe("defined");
  });

  it("is a gap when there is no rule to post through", () => {
    expect(proofStatus({ hasRule: false, bookStatus: "POSTED", failingGates: 0, klass: "PL" })).toBe("gap");
  });

  it("never claims verified while a control fails", () => {
    expect(proofStatus({ hasRule: true, bookStatus: "POSTED", failingGates: 2, klass: "BS-L" })).toBe("defined");
  });

  it("does not call a status event a gap for having no journal", () => {
    expect(proofStatus({ hasRule: false, bookStatus: "POSTED", failingGates: 0, klass: "NONE" })).toBe("verified");
  });
});

describe("lineageSteps", () => {
  it("runs source -> contract -> rule -> journal -> account -> report", () => {
    expect(lineageSteps(input()).map((s) => s.label)).toEqual([
      "Source record", "Contract", "Rule", "Journal line", "Ledger account", "Report line",
    ]);
  });

  it("names the fields the data does not carry instead of leaving blanks", () => {
    const steps = lineageSteps(input());
    const missing = steps.flatMap((s) => s.missing ?? []).map((m) => m.field);
    expect(missing.join(" ")).toContain("no feed stats");
    expect(missing.join(" ")).toContain("no rule version");
    expect(missing.join(" ")).toContain("posted journal ids");
    for (const step of steps) for (const m of step.missing ?? []) expect(m.why.length).toBeGreaterThan(10);
    // Each one is a tag, not a phrase: past ~24 characters it wraps inside the mono chip and reads
    // as an unfinished placeholder rather than a named absence.
    for (const step of steps) for (const m of step.missing ?? []) expect(m.field.length).toBeLessThanOrEqual(24);
  });

  it("says a status event has no journal rather than showing dashes", () => {
    const statusCard: EvidenceCard = {
      ...card,
      postingRule: undefined,
      event: { ...card.event, klass: "NONE", drCoa: "", crCoa: "", debitAccount: "", creditAccount: "" },
    };
    const journal = lineageSteps(input({ card: statusCard })).find((s) => s.label === "Journal line")!;
    expect(journal.value).toBe("no journal: status event");
    expect(journal.done).toBe(false);
  });
});

describe("reconciliationRows", () => {
  it("shows a zero difference only for a posted product", () => {
    for (const row of reconciliationRows(book)) expect(row.difference).toBe(0);
    for (const row of reconciliationRows({ ...book, status: "NO_INSTRUMENTS", instruments: 0, journals: 0 })) {
      expect(row.difference).toBeNull();
    }
  });

  it("is empty without a book row", () => {
    expect(reconciliationRows(undefined)).toEqual([]);
  });
});

describe("controlsEvidence", () => {
  it("scopes itself to the book and names the missing mapping", () => {
    const controls = controlsEvidence({ passed: 67, total: 67, failing: [] });
    expect(controls.scope).toBe("67 of 67 gates pass across the book");
    expect(controls.rows).toEqual([]);
    expect(controls.missing.field).toContain("no gate scope");
  });

  it("lists the failing gates when there are any", () => {
    const controls = controlsEvidence({ passed: 66, total: 67, failing: ["every journal balances"] });
    expect(controls.rows).toEqual([{ gate: "every journal balances", status: "FAIL" }]);
  });
});

describe("standardsEvidence", () => {
  it("carries both standards, the divergence and the policy gap", () => {
    const standards = standardsEvidence(card, event);
    expect(standards.ifrs.ref).toBe("IFRS 9 3.1.2");
    expect(standards.usGaap.ref).toBe("ASC 860");
    expect(standards.severity).toBe("Minor");
    expect(standards.missing.field).toContain("policy");
  });
});

describe("ruleCoverage", () => {
  it("counts the FIM lines nothing covers", () => {
    const coverage = ruleCoverage({ rules: 84, fimLines: 152, fimInUse: 77 })!;
    expect(coverage.uncovered).toBe(75);
    expect(coverage.sentence).toContain("75 do not");
  });

  it("is undefined when the counts were not read", () => {
    expect(ruleCoverage(undefined)).toBeUndefined();
  });
});
