import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ledgerReadTool } from "../server/ledger";
import { applySuspense, barWids, buildStages, LIFECYCLE_ORDER, money, orderEvents, shortMoney, stageCaption, stageLegs, SUSPENSE, topInstruments } from "../src/solutionView";

const ok = (data: unknown, evidence_id: string | null = "E000042") =>
  new Response(JSON.stringify({ status: "ok", evidence_id, data, display: {}, warnings: [] }), { status: 200 });

describe("solution view shaping", () => {
  it("orders lifecycle events canonically and puts unknown types last", () => {
    const ordered = orderEvents([
      { event_type: "ECL_UPDATE", count: 427 },
      { event_type: "WRITE_OFF", count: 7 },
      { event_type: "ORIGINATION", count: 60 },
      { event_type: "MYSTERY_EVENT", count: 999 },
      { event_type: "REPAYMENT", count: 4920 },
    ]).map((e) => e.event_type);
    expect(ordered.indexOf("ORIGINATION")).toBeLessThan(ordered.indexOf("REPAYMENT"));
    expect(ordered.indexOf("REPAYMENT")).toBeLessThan(ordered.indexOf("ECL_UPDATE"));
    expect(ordered[ordered.length - 1]).toBe("MYSTERY_EVENT");
    expect(LIFECYCLE_ORDER[0]).toBe("ORIGINATION");
  });

  it("formats minor units without floating point drift and keeps negatives", () => {
    expect(money(60442084)).toBe("604,420.84 USD");
    expect(money(15376741571)).toBe("153,767,415.71 USD");
    expect(money(-188882)).toBe("-1,888.82 USD");
    expect(money(0)).toBe("0.00 USD");
    expect(money(null)).toBe("—");
    expect(shortMoney(31000000000)).toBe("310M USD");
    expect(shortMoney(85800000)).toBe("858K USD");
  });

  it("caps the instrument list at the asked size", () => {
    const trace = { status: "ties", instruments: Array.from({ length: 8 }, (_, i) => ({ instrument_id: `C${i}`, amount_minor: i })) };
    expect(topInstruments(trace, 5)).toHaveLength(5);
    expect(topInstruments(null, 5)).toEqual([]);
  });

  it("groups real event types into lifecycle stage cards and drops empty stages", () => {
    const stages = buildStages(orderEvents([
      { event_type: "ORIGINATION", count: 60 },
      { event_type: "REPAYMENT", count: 4920 },
      { event_type: "INTEREST_ACCRUAL", count: 5019 },
      { event_type: "ECL_UPDATE", count: 427 },
    ]));
    expect(stages.map((s) => s.title)).toEqual(["Origination & funding", "Monthly installment", "Interest accrual", "Delinquency & ECL"]);
    expect(stages[0].count).toBe(60); // no RATE_RESET events in the model, so that stage is absent
    expect(stages.find((s) => s.title.startsWith("Rate reset"))).toBeUndefined();
  });

  it("aggregates a contract's stage journals into DR/CR legs and checks the balance", () => {
    const journals = [
      { event_type: "ORIGINATION", account: "1030", net_minor: 45000000, date: "2026-01-28" },
      { event_type: "ORIGINATION", account: "1010", net_minor: -44500000, date: "2026-01-28" },
      { event_type: "FEE_CHARGE", account: "4020", net_minor: -500000, date: "2026-01-28" },
      { event_type: "ECL_UPDATE", account: "1037", net_minor: -188882, date: "2026-03-31" },
      { event_type: "ECL_UPDATE", account: "4520", net_minor: 188882, date: "2026-03-31" },
    ];
    const orig = stageLegs(journals, ["ORIGINATION", "FEE_CHARGE"]);
    expect(orig.balanced).toBe(true);
    expect(orig.n).toBe(3);
    expect(orig.rows[0].account).toBe("1030");
    const ecl = stageLegs(journals, ["ECL_UPDATE"]);
    expect(ecl.balanced).toBe(true);
    expect(ecl.rows.map((r) => r.account).sort()).toEqual(["1037", "4520"]);
    expect(stageLegs([{ event_type: "ORIGINATION", account: "1030", net_minor: 1, date: "2026-01-28" }], ["ORIGINATION"]).balanced).toBe(false);
    expect(stageLegs(undefined, ["ORIGINATION"])).toEqual({ rows: [], balanced: true, n: 0 });
  });

  it("scales bar widths proportionally and never below a sliver", () => {
    expect(barWids([100, 50, 0])).toEqual([100, 50, 2]);
    expect(barWids([])).toEqual([]);
    expect(barWids([0, 0])).toEqual([0, 0]);
  });

  it("narrates a stage caption from the lifecycle's own numbers", () => {
    const stages = buildStages([{ event_type: "ORIGINATION", count: 60, first: "2026-01-28" }]);
    const cap = stageCaption(stages[0]);
    expect(cap).toContain("60 origination events since 2026-01-28");
    expect(cap).toContain("borrower signs");
  });

  it("parks the smallest leg in suspense and keeps the books balanced", () => {
    const rows = [
      { account: "1030", net_minor: 45000000, n: 1 },
      { account: "1010", net_minor: -44500000, n: 1 },
      { account: "4020", net_minor: -500000, n: 1 },
    ];
    const out = applySuspense(rows);
    expect(out.rows.find((r) => r.account === SUSPENSE.account)?.net_minor).toBe(-500000);
    expect(out.rows.filter((r) => r.account !== SUSPENSE.account)).toHaveLength(2);
    expect(out.rows.reduce((a, r) => a + r.net_minor, 0)).toBe(0); // suspense keeps the ledger balanced
    expect(applySuspense([])).toEqual({ rows: [], parked: 0 });
  });
});

describe("ledgerReadTool", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    vi.stubEnv("VOLT_LEDGER_URL", "http://ledger.test/");
    vi.stubEnv("VOLT_LEDGER_HOSTPORT", "");
    vi.stubEnv("VOLT_LEDGER_TOKEN", "secret-token");
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("posts the read to the ledger tool endpoint with the bearer token", async () => {
    fetchMock.mockResolvedValueOnce(ok([{ kpi_id: "KPI-NII" }]));
    const r = await ledgerReadTool("kpi_catalog", { category: "Earnings" });
    expect(r.status).toBe(200);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("http://ledger.test/v1/tools/kpi_catalog");
    expect((init as RequestInit).method).toBe("POST");
    expect(new Headers((init as RequestInit).headers).get("authorization")).toBe("Bearer secret-token");
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({ category: "Earnings" });
  });

  it("refuses to call anything when the service is not configured", async () => {
    vi.stubEnv("VOLT_LEDGER_TOKEN", "");
    const r = await ledgerReadTool("solution_architecture", {});
    expect(r.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
