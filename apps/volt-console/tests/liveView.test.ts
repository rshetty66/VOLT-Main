/**
 * The live payload, exercised without a warehouse.
 *
 * These tests are about the contract the screen depends on, not about SQL: one product's figures
 * come from its own rows, the portfolio figure is the same list unfiltered, a figure the warehouse
 * cannot answer is named in `missing` instead of being filled in from a file, and a failed read
 * degrades one figure rather than the screen.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setTransport } from "../server/warehouse.js";
import { clearLiveCache, loadLiveSource, liveProductView } from "../server/liveView.js";

const configure = () => {
  process.env.DATABRICKS_HOST = "https://dbc-1234.cloud.databricks.com";
  process.env.DATABRICKS_TOKEN = "dapi-not-a-real-token";
  process.env.DATABRICKS_WAREHOUSE_ID = "warehouse-id";
  delete process.env.VOLT_DATABRICKS_CATALOG;
  delete process.env.VOLT_DATABRICKS_SCHEMA;
  delete process.env.VOLT_DATABRICKS_CLOSE_SCHEMA;
};

type Answer = { match: RegExp; rows: Record<string, unknown>[] };

const answer = (answers: Answer[]) => async ({ body }: { body: string }) => {
  const statement = String((JSON.parse(body) as { statement?: string }).statement ?? "");
  const found = answers.find((entry) => entry.match.test(statement));
  const rows = found?.rows ?? [];
  const columns = rows.length > 0 ? Object.keys(rows[0]) : [];
  return {
    status: 200,
    json: {
      status: { state: "SUCCEEDED" },
      manifest: { schema: { columns: columns.map((name) => ({ name })) } },
      result: { data_array: rows.map((row) => columns.map((name) => row[name] ?? null)) },
    },
  };
};

const event = (evtId: string, prdId: string, extra: Record<string, unknown> = {}) => ({
  evt_id: evtId,
  prd_id: prdId,
  stg_id: "STG-01",
  arc_id: "ARC-1",
  fpr_id: "FPR-A001",
  l1: "Record to Report",
  l2: "Subledger Accounting",
  transaction_event: "Deposit received",
  accounting_event: "Post deposit",
  lifecycle_stage: "Booking",
  class: "BS-L",
  debit_account: "1000",
  debit_account_name: "Cash",
  credit_account: "2000",
  credit_account_name: "Customer deposits",
  primary_system: "Murex",
  initiator: "System",
  ifrs_entry: "Dr Cash; Cr Deposits",
  ifrs_ref: "IFRS 9 4.2.1",
  us_gaap_entry: "Same",
  us_gaap_ref: "ASC 942-405",
  ifrs_vs_gaap: "None",
  gl: "Y",
  consol: "Y",
  stat: "N",
  mgt: "N",
  reg: "Y",
  fp_a: "N",
  analytics: "N",
  ops: "N",
  ...extra,
});

const coverage = (prdId: string, overrides: Record<string, unknown> = {}) => ({
  prd_id: prdId,
  product_group: `Product ${prdId}`,
  line_of_business: "Retail",
  events_declared: "2",
  instruments: "200",
  journals: "1443",
  lines: "2886",
  accounts: "22",
  fim_lines: "17",
  dr: "100",
  coverage_status: "POSTED",
  coverage_note: "200 instruments",
  sources_mapped: "Temenos",
  ...overrides,
});

const baseAnswers = (): Answer[] => [
  { match: /prd_coverage/, rows: [coverage("PRD-05"), coverage("PRD-13", { coverage_status: "DESIGNED", instruments: "0", journals: "0", lines: "0", line_of_business: "Capital Markets" })] },
  { match: /stg_lifecycle_stage/, rows: [{ stg_id: "STG-01", stage: "Booking", events: "4" }] },
  { match: /evt_event_catalogue/, rows: [event("EVT-1", "PRD-05"), event("EVT-2", "PRD-05"), event("EVT-3", "PRD-13"), event("EVT-4", "PRD-13", { arc_id: "" })] },
  { match: /arc_posting_rule/, rows: [{ arc_id: "ARC-1" }] },
  { match: /arc_gaap_diff/, rows: [] },
  { match: /fpr_finance_taxonomy/, rows: [{ fpr_id: "FPR-A001", l1: "Record to Report", accounting_entry_treatment: "Dr Cash", ifrs_us_gaap_reg_reference: "IFRS 9" }] },
  { match: /ops_gate_results/, rows: [{ gate: "journals balanced", status: "PASS", detail: "0" }] },
  { match: /ops_product_gate_results/, rows: [{ gate: "coverage row", status: "PASS", detail: "0" }] },
  { match: /ops_product_event_gate_results/, rows: [{ gate: "event declared", status: "FAIL", detail: "1" }] },
  {
    match: /fact_close_task/,
    rows: [
      { period_name: "2026-01", stage_code: "BD1", task_name: "Reconcile deposits", task_type: "Reconciliation", owner_role: "Controller", status: "OPEN", due_bd: "1" },
      { period_name: "2026-01", stage_code: "BD2", task_name: "Review variance", task_type: "Variance", owner_role: "Product Control", status: "COMPLETE", due_bd: "2" },
    ],
  },
  { match: /GROUP BY i\.prd_id, l\.account/, rows: [{ prd: "PRD-05", account: "1000", account_name: "Cash", n: "2886" }] },
  { match: /count\(DISTINCT l\.journal_id\)/, rows: [{ prd: "PRD-05", journals: "1443", lines: "2886", dr: "409858056", cr: "409858056" }] },
  { match: /FROM .*fact_instrument GROUP BY prd_id/, rows: [{ prd: "PRD-05", n: "200" }] },
];

describe("the live product view", () => {
  beforeEach(() => {
    configure();
    clearLiveCache();
  });

  afterEach(() => {
    setTransport(null);
    clearLiveCache();
  });

  it("builds one product from its own rows, and the portfolio from the same list", async () => {
    setTransport(answer(baseAnswers()));
    const one = await liveProductView("PRD-05", "group.controller");
    expect("error" in one).toBe(false);
    if ("error" in one) return;
    expect(one.counts.events.product).toBe(2);
    expect(one.counts.events.global).toBe(4);
    expect(one.status?.value).toBe("Posted");
    expect(one.book?.journals).toBe(1443);
    expect(one.book?.balanced).toBe(true);
    expect(one.accounts.rows[0]).toMatchObject({ account: "1000", value: 2886, unit: "lines" });
    expect(one.evidence.gap).toBe(0);

    const all = await liveProductView("ALL", "group.controller");
    if ("error" in all) throw new Error(all.error);
    expect(all.counts.events.product).toBe(all.counts.events.global);
    expect(all.product).toBeNull();
  });

  it("counts a gate that failed, and says how many gates the warehouse automates", async () => {
    setTransport(answer(baseAnswers()));
    const view = await liveProductView("PRD-05", "group.controller");
    if ("error" in view) throw new Error(view.error);
    expect(view.dashboards.gates.enumerated).toBe(3);
    expect(view.dashboards.gates.passed).toBe(2);
    expect(view.dashboards.gates.failed).toBe(1);
    expect(view.dashboards.gates.note).toContain("ops_");
  });

  it("places the close on its own stages and opens the queue from the task status", async () => {
    setTransport(answer(baseAnswers()));
    const view = await liveProductView("PRD-05", "group.controller");
    if ("error" in view) throw new Error(view.error);
    expect(view.dashboards.calendar?.configured).toBe(true);
    expect(view.dashboards.calendar?.stages.map((stage) => stage.stage)).toEqual(["BD1", "BD2"]);
    expect(view.dashboards.calendar?.stages[0].reconciliations).toBe(1);
    expect(view.dashboards.queue.total).toBe(1);
    expect(view.dashboards.queue.items[0].object).toBe("Reconcile deposits");
  });

  it("reports the break inventory as absent rather than filling it from a file", async () => {
    setTransport(answer(baseAnswers()));
    const view = await liveProductView("PRD-05", "group.controller");
    if ("error" in view) throw new Error(view.error);
    expect(view.dashboards.breaks.openCount).toBe(0);
    expect(view.dashboards.breaks.byAge).toEqual([]);
    expect(view.missing.join(" ")).toContain("no reconciliation-break table");
    expect(view.provenance.live?.byFigure.breaks).toBe("snapshot");
    expect(view.provenance.snapshot).toContain("none");
  });

  it("names a failed read instead of serving a zero for it", async () => {
    setTransport(async ({ body }) => {
      const statement = String((JSON.parse(body) as { statement?: string }).statement ?? "");
      if (/evt_event_catalogue/.test(statement)) return { status: 502, json: null };
      const found = baseAnswers().find((entry) => entry.match.test(statement));
      const rows = found?.rows ?? [];
      const columns = rows.length > 0 ? Object.keys(rows[0]) : [];
      return {
        status: 200,
        json: {
          status: { state: "SUCCEEDED" },
          manifest: { schema: { columns: columns.map((name) => ({ name })) } },
          result: { data_array: rows.map((row) => columns.map((name) => row[name] ?? null)) },
        },
      };
    });
    const source = await loadLiveSource();
    expect(source.errors.join(" ")).toContain("the event catalogue");
    const view = await liveProductView("PRD-05", "group.controller");
    if ("error" in view) throw new Error(view.error);
    expect(view.provenance.liveError).toContain("the event catalogue");
    expect(view.counts.events.product).toBe(0);
  });

  it("refuses a product the role may not read", async () => {
    setTransport(answer(baseAnswers()));
    // analyst.demo and the default analyst role read Retail only; PRD-13 sits in Capital Markets.
    const view = await liveProductView("PRD-13", "analyst.demo");
    expect("error" in view).toBe(true);
    if (!("error" in view)) return;
    expect(view.status).toBe(403);

    const readable = await liveProductView("PRD-05", "analyst.demo");
    expect("error" in readable).toBe(false);
  });
});
