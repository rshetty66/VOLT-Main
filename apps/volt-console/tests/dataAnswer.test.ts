import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { answerDataQuestion, clearAnswerCache, normalizeQuestion, parsePick } from "../server/dataAnswer";
import { METRICS, metricById, metricData, metricsSettled, refreshMetrics, renderAnswer, resetMetrics } from "../server/dataMetrics";
import { dataLaneFits, type RunInput } from "../server/orchestrator";
import { setTransport } from "../server/warehouse";
import { resetCost } from "../server/cost";

const ENV = ["DATABRICKS_HOST", "DATABRICKS_TOKEN", "DATABRICKS_WAREHOUSE_ID", "VOLT_DATABRICKS_WAREHOUSE", "VOLT_DATA_LANE"];
const saved = Object.fromEntries(ENV.map((key) => [key, process.env[key]]));

beforeEach(() => {
  for (const key of ENV) delete process.env[key];
  setTransport(null);
  resetCost();
  resetMetrics();
  clearAnswerCache();
});

afterEach(() => {
  for (const key of ENV) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  setTransport(null);
});

/** A fake Haiku that answers with fixed text and counts its calls. */
const fakeHaiku = (reply: string) => {
  const calls: unknown[] = [];
  const client = {
    messages: {
      create: async (params: unknown) => {
        calls.push(params);
        return { content: [{ type: "text", text: reply }], usage: { input_tokens: 1200, output_tokens: 20 } };
      },
    },
  };
  return { client: client as never, calls };
};

const signal = new AbortController().signal;

describe("the metric set from the committed Databricks snapshot", () => {
  it("answers journal totals with the snapshot's own figures and its as-of time", () => {
    const data = metricData()!;
    const metric = metricById("journal_totals")!;
    const answer = metric.answer(data)!;
    expect(answer.headline).toContain(`${data.lineage.journals.toLocaleString("en-US")} journals`);
    expect(answer.headline).toContain(`${data.lineage.lines.toLocaleString("en-US")} journal lines`);
    const text = renderAnswer(metric, answer, data.stamps.lineage);
    expect(text).toContain(`Databricks snapshot, as of ${data.stamps.lineage.asOf}`);
  });

  it("filters a product and returns null when nothing matches, rather than a zero", () => {
    const data = metricData()!;
    const byProduct = metricById("journals_by_product")!;
    const one = byProduct.answer(data, "PRD-05")!;
    expect(one.rows).toHaveLength(1);
    expect(one.headline).toContain("1,444 journals");
    expect(byProduct.answer(data, "PRD-999")).toBeNull();
  });

  it("every metric answers from the snapshot without a filter", () => {
    const data = metricData()!;
    for (const m of METRICS) expect(m.answer(data), m.id).not.toBeNull();
  });
});

describe("the Haiku pick", () => {
  it("reads a metric and filter, and rejects none, unknown ids and garbage", () => {
    expect(parsePick('{"metric":"fx_by_currency","filter":"JPY"}')).toEqual({ metric: "fx_by_currency", filter: "JPY" });
    expect(parsePick('{"metric":"close_tasks","filter":""}')).toEqual({ metric: "close_tasks" });
    expect(parsePick('{"metric":"none"}')).toBeNull();
    expect(parsePick('{"metric":"invented_metric"}')).toBeNull();
    expect(parsePick("I think journals")).toBeNull();
  });
});

describe("the data answer lane", () => {
  it("answers from a template, then from the cache with no second model call", async () => {
    const { client, calls } = fakeHaiku('{"metric":"journals_by_product","filter":"PRD-05"}');
    const first = await answerDataQuestion("How many journals for PRD-05?", signal, client);
    expect(first.lane).toBe("template");
    expect(first.text).toContain("1,444 journals");
    expect(first.usage?.inputTokens).toBe(1200);
    const again = await answerDataQuestion("how many journals for PRD-05", signal, client);
    expect(again.lane).toBe("cache");
    expect(again.text).toBe(first.text);
    expect(calls).toHaveLength(1);
  });

  it("falls back when no metric fits or the filter matches nothing", async () => {
    expect((await answerDataQuestion("Why did the trial balance move?", signal, fakeHaiku('{"metric":"none"}').client)).lane).toBe("fallback");
    const none = await answerDataQuestion("Journals for PRD-999?", signal, fakeHaiku('{"metric":"journals_by_product","filter":"PRD-999"}').client);
    expect(none.lane).toBe("fallback");
    expect(none.text).toBeUndefined();
  });

  it("normalizes questions for the cache key", () => {
    expect(normalizeQuestion("  How MANY journals?? ")).toBe("how many journals");
  });
});

describe("which questions the lane takes", () => {
  const ask = (prompt: string, extra: Partial<RunInput> = {}) => ({ prompt, ...extra }) as RunInput;
  it("takes a plain lookup and leaves deliverables, follow-ups, other engines and the off switch to the full run", () => {
    expect(dataLaneFits(ask("How many journals are in the book?"), "", false)).toBe(true);
    expect(dataLaneFits(ask("Build a deck of journals by product"), "", false)).toBe(false);
    expect(dataLaneFits(ask("and for PRD-05?"), "", true)).toBe(false);
    expect(dataLaneFits(ask("How many journals are in the book?", { engine: "gpt" }), "", false)).toBe(false);
    expect(dataLaneFits(ask("How many journals are in the book?"), "earlier turn", true)).toBe(false);
    process.env.VOLT_DATA_LANE = "off";
    expect(dataLaneFits(ask("How many journals are in the book?"), "", false)).toBe(false);
  });
});

describe("the live refresh from Databricks", () => {
  it("re-reads sections live and keeps the snapshot for a section whose read fails", async () => {
    process.env.DATABRICKS_HOST = "https://dbc-1234.cloud.databricks.com";
    process.env.DATABRICKS_TOKEN = "dapi-not-a-real-token";
    process.env.DATABRICKS_WAREHOUSE_ID = "abcd1234";
    const table = (columns: string[], rows: unknown[][]) => ({
      status: 200,
      json: { status: { state: "SUCCEEDED" }, manifest: { schema: { columns: columns.map((name) => ({ name })) } }, result: { data_array: rows } },
    });
    setTransport(async ({ body }) => {
      const sql = (JSON.parse(body) as { statement: string }).statement;
      if (sql.includes("journals_outside_lineage")) return table(["journals", "lines", "rules", "accounts", "journals_outside_lineage"], [["9000", "17000", "90", "110", "0"]]);
      if (sql.includes("f.l1 AS domain")) return table(["domain", "journals", "dr"], [["Record to Report", "500", "1000"]]);
      if (sql.includes("fact_gaap_delta")) return { status: 200, json: { status: { state: "FAILED", error: { message: "table not found" } } } };
      return table([], []);
    });
    await refreshMetrics();
    const data = metricData()!;
    await metricsSettled();
    expect(data.stamps.lineage.source).toBe("live");
    expect(data.lineage.journals).toBe(9000);
    expect(metricById("journal_totals")!.answer(data)!.headline).toContain("9,000 journals");
    expect(data.stamps.gaap.source).toBe("snapshot");
    expect(data.gaap.rules).toBe(28);
  });
});
