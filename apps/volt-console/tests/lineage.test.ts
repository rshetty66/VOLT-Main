/**
 * The lineage graph, exercised without a warehouse.
 *
 * What matters here is the distinction the tab draws: a hop with a recorded column edge is evidence,
 * a hop with only a registry key is a definition, and the graph must never label the second as the
 * first. These tests pin that, plus the two ways the chain can be short: an event with no instance
 * row, and a journal that does not balance.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setTransport } from "../server/warehouse.js";
import { clearLiveCache } from "../server/liveView.js";
import { eventLineage } from "../server/lineage.js";

const configure = () => {
  process.env.DATABRICKS_HOST = "https://dbc-1234.cloud.databricks.com";
  process.env.DATABRICKS_TOKEN = "dapi-not-a-real-token";
  process.env.DATABRICKS_WAREHOUSE_ID = "warehouse-id";
};

type Row = Record<string, unknown>;

const catalogueRow = (overrides: Row = {}): Row => ({
  evt_id: "EVT-0101",
  prd_id: "PRD-05",
  stg_id: "STG-01",
  arc_id: "NONFIN",
  fpr_id: "FPR-A001",
  l1: "Record to Report",
  l2: "Subledger Accounting",
  l3: "Deposits",
  transaction_event: "Deposit received",
  accounting_event: "Post deposit",
  class: "BS-L",
  debit_account: "1000",
  debit_account_name: "Cash",
  credit_account: "2000",
  credit_account_name: "Customer deposits",
  primary_system: "Murex",
  reg_reports_feeds: "",
  ...overrides,
});

const transport = (rows: Row[], edges: Row[], journal: Row[], instance: Row[] = [{ event_id: "E-1", rows: "1" }]) =>
  async ({ body }: { body: string }) => {
    const statement = String((JSON.parse(body) as { statement?: string }).statement ?? "");
    let answer: Row[] = [];
    // The edges statement names every table in the chain, so it is matched before any table name:
    // matching on "fact_journal_line" first would answer the edges read with journal rows.
    if (/column_lineage/.test(statement)) answer = edges;
    else if (/evt_event_catalogue/.test(statement)) answer = rows;
    else if (/FROM \S+fact_event/.test(statement)) answer = instance;
    else if (/FROM \S+fact_journal_line/.test(statement)) answer = journal;
    const columns = answer.length > 0 ? Object.keys(answer[0]) : [];
    return {
      status: 200,
      json: {
        status: { state: "SUCCEEDED" },
        manifest: { schema: { columns: columns.map((name) => ({ name })) } },
        result: { data_array: answer.map((row) => columns.map((name) => row[name] ?? null)) },
      },
    };
  };

describe("event lineage", () => {
  beforeEach(() => {
    configure();
    clearLiveCache();
  });

  afterEach(() => {
    setTransport(null);
    clearLiveCache();
  });

  it("separates a recorded write from a declared key", async () => {
    setTransport(
      transport(
        [catalogueRow()],
        [
          {
            src: "workspace.registry.fact_journal_line",
            sc: "amount_minor",
            tgt: "workspace.registry_r2r.journal_entry_line",
            tc: "credit_amount",
            n: "12",
            last_seen: "2026-12-08T01:50:28.207Z",
          },
        ],
        [{ lines: "4", journals: "2", dr: "1000", cr: "1000" }],
      ),
    );

    const graph = await eventLineage("EVT-0101");
    if ("status" in graph) throw new Error(String(graph.error));
    const book = graph.hops.find((hop) => hop.id === "book");
    const fim = graph.hops.find((hop) => hop.id === "fim");
    expect(book?.evidenced).toBe(true);
    expect(book?.observed[0]).toMatchObject({ fromColumn: "amount_minor", toColumn: "credit_amount", rows: 12 });
    // the FIM line rests on fpr_id, and no write edge was recorded for it
    expect(fim?.evidenced).toBe(false);
    expect(graph.lastObserved).toBe("2026-12-08T01:50:28.207Z");
    expect(graph.narrative[1]).toContain("registry keys");
  });

  it("counts the journal and says whether it balances", async () => {
    setTransport(transport([catalogueRow()], [], [{ lines: "4", journals: "2", dr: "1000", cr: "900" }]));
    const graph = await eventLineage("EVT-0101");
    if ("status" in graph) throw new Error(String(graph.error));
    const journal = graph.hops.find((hop) => hop.id === "journal");
    expect(journal?.value).toContain("4 lines");
    expect(journal?.note).toContain("not balanced");
    expect(graph.narrative[0]).toContain("do not balance");
  });

  it("says plainly that an event with no instance row cannot post", async () => {
    setTransport(async ({ body }: { body: string }) => {
      const statement = String((JSON.parse(body) as { statement?: string }).statement ?? "");
      const answer: Row[] =
        /column_lineage/.test(statement)
          ? []
          : /evt_event_catalogue/.test(statement)
            ? [catalogueRow()]
            : /FROM \S+fact_event/.test(statement)
              ? []
              : [];
      const columns = answer.length > 0 ? Object.keys(answer[0]) : [];
      return {
        status: 200,
        json: {
          status: { state: "SUCCEEDED" },
          manifest: { schema: { columns: columns.map((name) => ({ name })) } },
          result: { data_array: answer.map((row) => columns.map((name) => row[name] ?? null)) },
        },
      };
    });
    const graph = await eventLineage("EVT-0101");
    if ("status" in graph) throw new Error(String(graph.error));
    const instance = graph.hops.find((hop) => hop.id === "instance");
    expect(instance?.value).toBe("no instance");
    expect(graph.narrative.join(" ")).toContain("designed and not posted");
  });

  it("says one event is design only, not that the product is broken", async () => {
    // 28 catalogued events; 27 of them post, and this one does not. The chain has to say which of
    // those two facts it is, because "no journal line" on its own reads as a dead product.
    const catalogue = Array.from({ length: 28 }, (_, index) =>
      catalogueRow({ evt_id: `EVT-${String(101 + index).padStart(4, "0")}` }),
    );
    setTransport(async ({ body }: { body: string }) => {
      const statement = String((JSON.parse(body) as { statement?: string }).statement ?? "");
      let answer: Row[] = [];
      if (/column_lineage/.test(statement)) answer = [];
      else if (/evt_event_catalogue/.test(statement)) answer = catalogue;
      else if (/regexp_extract\(event_id/.test(statement)) answer = [{ posted: "27", example: "EVT-0102" }];
      else if (/FROM \S+fact_event/.test(statement)) answer = [{ event_id: "PRD-05-00051-EVT-0101-00", rows: "1" }];
      else if (/FROM \S+fact_journal_line/.test(statement)) answer = [{ lines: "0", journals: "0", dr: "0", cr: "0" }];
      const columns = answer.length > 0 ? Object.keys(answer[0]) : [];
      return {
        status: 200,
        json: {
          status: { state: "SUCCEEDED" },
          manifest: { schema: { columns: columns.map((name) => ({ name })) } },
          result: { data_array: answer.map((row) => columns.map((name) => row[name] ?? null)) },
        },
      };
    });

    const graph = await eventLineage("EVT-0101");
    if ("status" in graph) throw new Error(String(graph.error));
    expect(graph.coverage).toMatchObject({ prdId: "PRD-05", catalogued: 28, posted: 27, example: "EVT-0102" });
    const journal = graph.hops.find((hop) => hop.id === "journal");
    expect(journal?.value).toBe("no line");
    expect(journal?.note).toContain("27 of PRD-05's 28 catalogued events have lines");
    expect(graph.narrative.join(" ")).toContain("this event and not this product");
  });

  it("counts the book hop's mappings the way its badge does", async () => {
    setTransport(
      transport(
        [catalogueRow()],
        [
          {
            src: "workspace.registry.fact_journal_line",
            sc: "amount_minor",
            tgt: "workspace.registry_r2r.journal_entry_line",
            tc: "credit_amount",
            n: "12",
            last_seen: "2026-12-08T01:50:28.207Z",
          },
        ],
        [{ lines: "4", journals: "2", dr: "1000", cr: "1000" }],
      ),
    );

    const graph = await eventLineage("EVT-0101");
    if ("status" in graph) throw new Error(String(graph.error));
    const book = graph.hops.find((hop) => hop.id === "book");
    // the same edges the "recorded · 1 edge" badge counts, not the edges leaving the line table
    expect(book?.value).toBe("1 column mapping");
    expect(book?.observed).toHaveLength(1);
  });

  it("refuses an id that is not a registry key, and reports an unknown one", async () => {
    setTransport(transport([catalogueRow()], [], []));
    const bad = await eventLineage("EVT 0101; drop table x");
    expect("status" in bad && bad.status).toBe(400);
    const missing = await eventLineage("EVT-9999");
    expect("status" in missing && missing.status).toBe(404);
  });
});
