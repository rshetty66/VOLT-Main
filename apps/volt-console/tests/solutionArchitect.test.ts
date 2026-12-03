import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ledgerReadTool } from "../server/ledger";
import { applySuspense, barWids, buildStages, chooserIdeas, LIFECYCLE_ORDER, money, normalizeLifecycle, orderEvents, rulePreviewRows, shortMoney, stageCaption, stageLegs, stageRuleGroups, SUSPENSE, topInstruments } from "../src/solutionView";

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

  it("returns the ENTIRE lifecycle: every stage selectable, empty ones flagged not dropped", () => {
    const stages = buildStages(orderEvents([
      { event_type: "ORIGINATION", count: 60 },
      { event_type: "REPAYMENT", count: 4920 },
      { event_type: "INTEREST_ACCRUAL", count: 5019 },
      { event_type: "ECL_UPDATE", count: 427 },
      { event_type: "WRITE_OFF", count: 7 },
    ]));
    expect(stages.map((s) => s.title)).toEqual([
      "Origination & funding", "Payments & interest", "Interest accrual",
      "Rate reset & modification", "Delinquency & ECL", "Write-off & recovery",
    ]);
    const reset = stages.find((s) => s.title.startsWith("Rate reset"))!;
    expect(reset.empty).toBe(true); // no RATE_RESET events in the model, but the scenario stays selectable
    expect(reset.count).toBe(0);
    expect(stages.find((s) => s.title.startsWith("Write-off"))!.count).toBe(7);
    expect(stages.find((s) => s.title.startsWith("Origination"))!.empty).toBe(false);
  });

  it("narrates an empty stage as a scenario that has not fired, never an error", () => {
    const stages = buildStages([]);
    const cap = stageCaption(stages.find((s) => s.title.startsWith("Rate reset"))!, "MRTG");
    expect(cap).toContain("MRTG");
    expect(cap).toContain("has not fired");
    expect(cap).toContain("rule path");
  });

  it("marks a stage out-of-library when the book's lifecycle cannot fire it, and says so plainly", () => {
    // A card book revolves at a fixed rate: its library has no RATE_RESET or MODIFICATION event.
    const cardLibrary = ["ORIGINATION", "FEE_CHARGE", "INTEREST_ACCRUAL", "INTEREST_PAID", "REPAYMENT", "ECL_UPDATE", "WRITE_OFF", "CHARGEBACK"];
    const stages = buildStages([], cardLibrary);
    const reset = stages.find((s) => s.title.startsWith("Rate reset"))!;
    expect(reset.empty).toBe(true);
    expect(reset.inLibrary).toBe(false);
    const cap = stageCaption(reset, "CARD_RETAIL");
    expect(cap).toContain("not part of this book's lifecycle");
    expect(cap).toContain("by design");
    expect(cap).not.toContain("has not fired");
    // A mortgage library does hold resets: the same empty stage stays "not fired yet".
    const mort = buildStages([], [...cardLibrary, "RATE_RESET", "MODIFICATION"]);
    const mreset = mort.find((s) => s.title.startsWith("Rate reset"))!;
    expect(mreset.inLibrary).toBe(true);
    expect(stageCaption(mreset, "MRTG_5Y_VAR")).toContain("has not fired");
    // Unknown library (older payload): never claim by-design without evidence.
    const unknown = buildStages([]);
    expect(unknown.find((s) => s.title.startsWith("Rate reset"))!.inLibrary).toBe(true);
  });

  it("builds the stepper from the product's own lifecycle catalog when the payload carries it", () => {
    const catalog = [
      { event_type: "ORIGINATION", name: "Card issued", description: "Credit limit drawn at issue", seq: 10, emitted: "Y" },
      { event_type: "FEE_CHARGE", name: "Fees charged", description: "Annual and service fees billed", seq: 20, emitted: "Y" },
      { event_type: "CHARGEBACK", name: "Chargeback", description: "Disputed transaction reversed", seq: 80, emitted: "N" },
    ];
    const events = [
      { event_type: "ORIGINATION", count: 2160, first: "2026-01-28" },
      { event_type: "FEE_CHARGE", count: 2160, first: "2026-01-28" },
    ];
    const stages = buildStages(events, ["ORIGINATION", "FEE_CHARGE", "CHARGEBACK"], catalog);
    // names and order come from the catalog, not the generic credit lifecycle
    expect(stages.map((s) => s.title)).toEqual(["Card issued", "Fees charged", "Chargeback"]);
    expect(stages[0].count).toBe(2160);
    expect(stages[2].empty).toBe(true);
    // the catalog entry the engine never emits stays out-of-library: by design, not "not fired yet"
    expect(stages[2].inLibrary).toBe(false);
    expect(stageCaption(stages[2], "CARD_RETAIL")).toContain("by design");
    // a caption with no hand-written story falls back to the catalog's own description
    expect(stageCaption(stages[0], "CARD_RETAIL")).toContain("Credit limit drawn at issue");
    // fired events the catalog does not know still get a stage - reported, never dropped
    const stages2 = buildStages([{ event_type: "MYSTERY", count: 5, first: "2026-02-01" }], [], catalog);
    expect(stages2.find((s) => s.title === "MYSTERY")?.count).toBe(5);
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

  it("narrates a stage caption from the lifecycle's own numbers, named for the focused product", () => {
    const stages = buildStages([{ event_type: "ORIGINATION", count: 60, first: "2026-01-28" }]);
    const cap = stageCaption(stages[0], "CARD_RETAIL");
    expect(cap).toContain("60 origination events since 2026-01-28");
    expect(cap).toContain("CARD_RETAIL is born");
    expect(cap).not.toContain("borrower"); // a card book is focused: no loan words
  });

  it("coerces the ledger's integer-string amounts before any arithmetic", () => {
    // The wire carries minor units as strings; adding two strings concatenates and once printed a 4.6e27 debit.
    const l = normalizeLifecycle({
      contract_count: "420", events: [{ event_type: "REPAYMENT", count: "2160" }],
      top_contracts: [{ contract_id: "02-000386", entity: "002", business_line: "BL01", credit_stage: "1", carrying_minor: "60442084" }],
      journal_accounts: [{ account: "1030", name: "Mortgage loans receivable", debit_minor: "15376741571", credit_minor: "0", journals: "420" }],
      gl_trace: { status: "ties", gl_minor: "15376741571", from_instruments_minor: "15376741571", untraced_minor: "0", instruments: [{ instrument_id: "02-000386", amount_minor: "60442084" }] },
      contract: { instrument_id: "02-000386", journals: [{ event_type: "REPAYMENT", account: "1010", net_minor: "-100000", date: "2026-02-28" }, { event_type: "REPAYMENT", account: "1030", net_minor: "90000", date: "2026-02-28" }] },
      product_totals: { debits_minor: "1000", credits_minor: "1000", balanced: true },
    } as never);
    expect(l!.contract_count).toBe(420);
    expect(l!.gl_trace!.gl_minor).toBe(15376741571);
    expect(l!.top_contracts![0].carrying_minor).toBe(60442084);
    // The contract legs now sum as numbers: balanced, not a concatenated mega-string.
    const legs = stageLegs(l!.contract!.journals, ["REPAYMENT"]);
    expect(legs.balanced).toBe(false); // 90,000 - 100,000 = -10,000 left over: honest, and a number
    expect(legs.rows[0].net_minor).toBe(-100000); // rows sort by magnitude
    expect(legs.rows.reduce((a, r) => a + r.net_minor, 0)).toBe(-10000);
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

  const LIFE = {
    contract_count: 1, map_rules: [{ balance_type: "CARRYING", account: "1030", sign: 1 }],
    acct_rules: [
      { event_type: "REPAYMENT", rules: [{ rule_id: "R-REPAY-MORT_5Y_FIXED", product: "MORT_5Y_FIXED", entity: "ALL", policy: "POL-IFRS9", note: "Principal repaid derecognises the loan",
        lines: [{ seq: "1", dr_cr: "DR", account: "1010", basis: "EVENT_AMOUNT", sign: "1", delta: null }, { seq: "2", dr_cr: "DR", account: "1030", basis: "EVENT_AMOUNT", sign: "-1", delta: null }] }] },
      { event_type: "WRITE_OFF", rules: [{ rule_id: "R-WOFF-MORT_5Y_FIXED", product: "MORT_5Y_FIXED", entity: "ALL", policy: "POL-IFRS9", note: "Write-off utilises the allowance",
        lines: [{ seq: "1", dr_cr: "DR", account: "1037", basis: "EVENT_AMOUNT", sign: "1", delta: null }] }] },
    ],
    events: [{ event_type: "REPAYMENT", count: 4920 }],
  };

  it("scopes the accounting rules to the selected stage, not the product's whole dump", () => {
    const l = normalizeLifecycle(LIFE as never);
    const repayment = stageRuleGroups(l, ["REPAYMENT", "INTEREST_PAID"]);
    expect(repayment).toHaveLength(1);
    expect(repayment[0].rules[0].rule_id).toBe("R-REPAY-MORT_5Y_FIXED");
    expect(stageRuleGroups(l, ["RATE_RESET", "MODIFICATION"])).toEqual([]); // no rule: the gap shows honestly
    // Wire strings coerced: seq and sign are numbers after normalization.
    expect(repayment[0].rules[0].lines[0].seq).toBe(1);
    expect(repayment[0].rules[0].lines[1].sign).toBe(-1);
  });

  it("builds the not-fired posting preview from the rule lines, with no invented amounts", () => {
    const l = normalizeLifecycle(LIFE as never);
    const rows = rulePreviewRows(stageRuleGroups(l, ["REPAYMENT", "INTEREST_PAID"]));
    expect(rows.map((r) => r.account).sort()).toEqual(["1010", "1030"]);
    expect(rows.find((r) => r.account === "1030")!.sign).toBe(-1); // the credit side of the derecognition
    expect(rows.find((r) => r.account === "1030")!.rule_ids).toEqual(["R-REPAY-MORT_5Y_FIXED"]);
    expect(rulePreviewRows([])).toEqual([]);
  });

  it("chooserIdeas tailors the ask prompts to what was clicked", () => {
    // a dataset question gets a drilldown and a profile of that exact table
    const ds = chooserIdeas("Why is fct_gl_balance the reconciliation anchor for {product}?".replaceAll("{product}", "MRTG"));
    expect(ds[0]).toContain("fct_gl_balance");
    expect(ds.some((q) => q.includes("Show me what the fct_gl_balance dataset holds"))).toBe(true);
    expect(ds.some((q) => q.includes("Profile the fct_gl_balance figures"))).toBe(true);
    expect(ds.some((q) => q.includes("sign-off"))).toBe(true);
    expect(ds.length).toBeLessThanOrEqual(4);
    // a non-dataset question gets the drivers and segment-cut follow-ups instead
    const node = chooserIdeas("Why is the FSDM schema the canonical home for the finance information model?");
    expect(node.some((q) => q.includes("which accounts and contracts drive it"))).toBe(true);
    expect(node.some((q) => q.includes("Cut that by customer segment"))).toBe(true);
    // the clicked question itself is always first and never duplicated
    expect(node[0]).toBe("Why is the FSDM schema the canonical home for the finance information model?");
    expect(new Set(node).size).toBe(node.length);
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
