/** Orchestration PR: run timeline (step, rewind, rerun) and the approvals inbox ranked by a stated demo risk rule. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RunTimeline, clampCursor, stepState, type Step } from "../src/components/RunTimeline";
import { ApprovalsInbox, HIGH_MINOR, MEDIUM_MINOR, RISK_RULE, amountOf, byRisk, cad, riskOf, type Item } from "../src/components/ApprovalsInbox";
import { navOf as pillarOf } from "../src/pillars";

const steps: Step[] = [
  { id: "a", who: "Lead", text: "planned the work", bad: false, pending: false },
  { id: "b", who: "Close specialist", text: "read fact_close_task", detail: "registry_close", bad: false, pending: false },
  { id: "c", who: "Verifier", text: "checked the gates", bad: true, pending: false },
];

describe("run timeline", () => {
  it("keeps the cursor on a real step", () => {
    expect(clampCursor(-3, 3)).toBe(0);
    expect(clampCursor(9, 3)).toBe(2);
    expect(clampCursor(1.4, 3)).toBe(1);
    expect(clampCursor(5, 0)).toBe(0);
  });

  it("dims what comes after the rewound step", () => {
    expect([0, 1, 2].map((i) => stepState(i, 1))).toEqual(["past", "now", "later"]);
  });

  it("opens on the last step, with rewind, play and rerun", () => {
    const html = renderToStaticMarkup(<RunTimeline steps={steps} onRerun={() => {}} />);
    expect(html).toContain("Step 3 of 3");
    expect(html).toContain('aria-label="Rewind the run"');
    expect(html).toContain("Replay");
    expect(html).toContain("Rerun");
    expect(html).toContain("failed");
  });

  it("offers no rerun while the run has no regenerate", () => {
    expect(renderToStaticMarkup(<RunTimeline steps={steps} />)).not.toContain("Rerun");
    expect(renderToStaticMarkup(<RunTimeline steps={[]} />)).toBe("");
  });
});

describe("approvals by risk", () => {
  const base = { level: "instrument", reason_code: "ACCRUAL", reverses: null };

  it("sizes an entry by its debits", () => {
    expect(amountOf([{ account: "1", debit_minor: 500, credit_minor: 0 }, { account: "2", debit_minor: 0, credit_minor: 500 }])).toBe(500);
    expect(amountOf([])).toBeNull();
  });

  it("applies the stated demo rule", () => {
    expect(riskOf({ ...base, level: "gl" }, 1).risk).toBe("high");
    expect(riskOf(base, HIGH_MINOR).risk).toBe("high");
    expect(riskOf(base, null).risk).toBe("high");
    expect(riskOf(base, MEDIUM_MINOR).risk).toBe("medium");
    expect(riskOf({ ...base, reverses: "ADJ-00001" }, 100).risk).toBe("medium");
    expect(riskOf({ ...base, reason_code: "ERROR_CORRECTION" }, 100).risk).toBe("medium");
    expect(riskOf(base, MEDIUM_MINOR - 1).risk).toBe("low");
    expect(RISK_RULE.high).toMatch(/GL-level/);
  });

  it("puts the largest first within a tier", () => {
    const it = (id: string, amt: number): Item => ({ adj_id: id, level: "instrument", period: "2026-03", product: "PRD-05", reason_code: "ACCRUAL", rationale: "r", prepared_by: "p", status: "SUBMITTED", reverses: null, journal_ref: null, amount_minor: amt, ...riskOf(base, amt) });
    const g = byRisk([it("ADJ-00001", 100), it("ADJ-00002", 900), it("ADJ-00003", HIGH_MINOR)]);
    expect(g.low.map((x) => x.adj_id)).toEqual(["ADJ-00002", "ADJ-00001"]);
    expect(g.high.map((x) => x.adj_id)).toEqual(["ADJ-00003"]);
    expect(cad(123456)).toBe("CAD 1,235");
  });

  it("shows the rule on screen and labels it a demo, not a client policy", () => {
    const html = renderToStaticMarkup(<ApprovalsInbox />);
    expect(html).toContain("Risk rule (demo, not a client policy)");
    expect(html).toContain("Approvals inbox");
  });

  it("sits under Orchestration", () => {
    expect(pillarOf("approvals")).toBe("close");
  });
});
