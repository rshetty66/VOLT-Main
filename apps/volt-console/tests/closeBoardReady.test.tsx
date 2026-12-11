/** Board-ready spec 2026-12-11, screen 4: Close headline, status text, friendly approvals errors, flux units. */
import { describe, expect, it } from "vitest";
import { closeHeadline, statusLabel } from "../src/components/ProcessFlows";
import { approverError, refusal } from "../src/components/ApprovalsInbox";
import { cad, telemetryHeadline } from "../src/components/OrchestrationBrief";

const stage = (code: string, tasks: number, complete: number) => ({ code, name: code, purpose: "", pcf: null, tasks, complete });

describe("Close screen", () => {
  it("leads with where the close stands, with counts and percent", () => {
    const st = [stage("BD0", 2, 2), ...Array.from({ length: 6 }, (_, i) => stage(`BD${i + 1}`, 3, 3)).slice(0, 6), stage("BD7", 3, 2)];
    st[1].tasks = 3; // 2 + 3*6 + 3 = 23 in this sample
    const done = st.reduce((s, x) => s + x.complete, 0);
    const total = st.reduce((s, x) => s + x.tasks, 0);
    expect(closeHeadline(st)).toBe(`Close is open at BD7: ${done} of ${total} tasks done (${Math.round((100 * done) / total)}%) across 8 banking days.`);
    expect(closeHeadline([stage("BD0", 2, 2)])).toBe("Close is complete: 2 of 2 tasks done (100%) across 1 banking days.");
  });
  it("gives every status an icon and words, not colour alone", () => {
    expect(statusLabel(3, 3)).toEqual({ icon: "✓", text: "Complete", ok: true });
    expect(statusLabel(2, 3)).toEqual({ icon: "○", text: "1 of 3 open", ok: false });
  });
});

describe("Approvals inbox errors", () => {
  it("asks a signed-out user to sign in as an approver, never shows a status code", () => {
    expect(approverError(new Error("/api/adjustments: 403"))).toEqual({ kind: "auth", title: "Sign in as an approver to see adjustments waiting on you." });
    expect(approverError(new Error("/api/adjustments: 502")).title).toBe("Couldn't reach the ledger service.");
    expect(refusal(401, {})).toMatch(/^sign in as an approver/);
    expect(refusal(500, { error: "/api/adjustments/A1/approve: 500" })).not.toMatch(/\/api\/|500/);
    expect(refusal(409, { data: { message: "Four eyes: the preparer cannot approve." } })).toBe("Four eyes: the preparer cannot approve.");
  });
});

describe("Agent telemetry", () => {
  it("labels flux figures with the currency", () => {
    expect(cad(-8_800_000)).toBe("-CA$8.8M");
    expect(cad(263_000)).toBe("CA$263k");
  });
  it("leads with the number of asks", () => {
    expect(telemetryHeadline([])).toMatch(/raised nothing/);
    expect(telemetryHeadline([{ id: "a", title: "1 journal outside lineage", why: "", prompt: "" }])).toBe("Agents raised 1 ask from the close data, starting with 1 journal outside lineage.");
  });
});
