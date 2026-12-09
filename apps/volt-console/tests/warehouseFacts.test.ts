/**
 * The live figures, exercised without a warehouse.
 *
 * The seam already lets a test replace the network (`setTransport`), so these tests assert the
 * behaviour that matters and not the SQL: a figure that came back is marked live, a figure that did
 * not is left on the snapshot rather than defaulted to zero, and a failed read is reported instead
 * of being hidden.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setTransport } from "../server/warehouse.js";
import { clearFactsCache, warehouseFacts } from "../server/warehouseFacts.js";

const configure = () => {
  process.env.DATABRICKS_HOST = "https://dbc-1234.cloud.databricks.com";
  process.env.DATABRICKS_TOKEN = "dapi-not-a-real-token";
  process.env.DATABRICKS_WAREHOUSE_ID = "warehouse-id";
  delete process.env.VOLT_DATABRICKS_CATALOG;
  delete process.env.VOLT_DATABRICKS_SCHEMA;
  delete process.env.VOLT_DATABRICKS_R2R_SCHEMA;
};

/** One canned answer per statement, keyed by a fragment of the SQL. */
const transportFor = (answers: { match: RegExp; rows: unknown[][]; columns: string[] }[]) =>
  async ({ body }: { body: string }) => {
    const statement = String((JSON.parse(body) as { statement?: string }).statement ?? "");
    const answer = answers.find((entry) => entry.match.test(statement));
    if (!answer) return { status: 200, json: { status: { state: "SUCCEEDED" }, manifest: { schema: { columns: [] } }, result: { data_array: [] } } };
    return {
      status: 200,
      json: {
        status: { state: "SUCCEEDED" },
        manifest: { schema: { columns: answer.columns.map((name) => ({ name })) } },
        result: { data_array: answer.rows },
      },
    };
  };

describe("warehouse facts", () => {
  beforeEach(() => {
    configure();
    clearFactsCache();
  });

  afterEach(() => {
    setTransport(null);
    clearFactsCache();
  });

  it("marks each figure live when the warehouse answered it", async () => {
    setTransport(
      transportFor([
        {
          match: /evt_event_catalogue/,
          columns: ["prd", "n"],
          rows: [
            ["PRD-05", "28"],
            ["PRD-13", "12"],
          ],
        },
        {
          match: /journal_entry_line/,
          columns: ["k", "n"],
          rows: [
            ["journals", "8731"],
            ["journal_lines", "16317"],
            ["trial_balance", "262"],
            ["gaap_diffs", "49"],
          ],
        },
      ]),
    );

    const facts = await warehouseFacts();
    expect(facts).not.toBeNull();
    expect(facts?.eventsByProduct["PRD-05"]).toBe(28);
    expect(facts?.eventsTotal).toBe(40);
    expect(facts?.journals).toBe(8731);
    expect(facts?.journalLines).toBe(16317);
    expect(facts?.trialBalance).toBe(262);
    expect(facts?.gaapDiffs).toBe(49);
    expect(facts?.byFigure.events).toBe("live");
    expect(facts?.byFigure.journals).toBe("live");
    expect(facts?.statements.length).toBe(2);
    expect(facts?.error).toBeNull();
  });

  it("keeps a figure on the snapshot when its read fails, and says so", async () => {
    setTransport(async ({ body }) => {
      const statement = String((JSON.parse(body) as { statement?: string }).statement ?? "");
      if (/evt_event_catalogue/.test(statement)) return { status: 502, json: null };
      return {
        status: 200,
        json: {
          status: { state: "SUCCEEDED" },
          manifest: { schema: { columns: [{ name: "k" }, { name: "n" }] } },
          result: { data_array: [["journals", "8731"]] },
        },
      };
    });

    const facts = await warehouseFacts();
    expect(facts?.byFigure.events).toBe("snapshot");
    expect(facts?.eventsByProduct).toEqual({});
    expect(facts?.journals).toBe(8731);
    expect(facts?.byFigure.journals).toBe("live");
    expect(facts?.error).toContain("events per product");
  });

  it("returns null when no warehouse is configured, so the payload stays on the snapshot", async () => {
    delete process.env.DATABRICKS_HOST;
    expect(await warehouseFacts()).toBeNull();
  });

  it("reads the schema names from the environment", async () => {
    process.env.VOLT_DATABRICKS_CATALOG = "volt";
    process.env.VOLT_DATABRICKS_SCHEMA = "fin";
    process.env.VOLT_DATABRICKS_R2R_SCHEMA = "book";
    const seen: string[] = [];
    setTransport(async ({ body }) => {
      seen.push(String((JSON.parse(body) as { statement?: string }).statement ?? ""));
      return { status: 200, json: { status: { state: "SUCCEEDED" }, manifest: { schema: { columns: [] } }, result: { data_array: [] } } };
    });
    const facts = await warehouseFacts();
    expect(facts?.catalog).toBe("volt.fin");
    expect(seen.join(" ")).toContain("volt.fin.evt_event_catalogue");
    expect(seen.join(" ")).toContain("volt.book.journal_entry");
    delete process.env.VOLT_DATABRICKS_CATALOG;
    delete process.env.VOLT_DATABRICKS_SCHEMA;
    delete process.env.VOLT_DATABRICKS_R2R_SCHEMA;
  });
});
