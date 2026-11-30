import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ledgerReadTool } from "../server/ledger";
import { LIFECYCLE_ORDER, money, orderEvents, shortMoney, topInstruments } from "../src/solutionView";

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
