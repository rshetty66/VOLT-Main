import express from "express";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readOnly, runStatement, setTransport, warehouseRouter, warehouseStatus } from "../server/warehouse";
import { resetCost } from "../server/cost";

const withServer = async (mount: (app: express.Express) => void, run: (base: string) => Promise<void>) => {
  const app = express();
  app.use(express.json());
  mount(app);
  const server = app.listen(0);
  const { port } = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
};

const ENV = ["DATABRICKS_HOST", "DATABRICKS_TOKEN", "DATABRICKS_WAREHOUSE_ID", "VOLT_DATABRICKS_WAREHOUSE"];
const saved = Object.fromEntries(ENV.map((key) => [key, process.env[key]]));

const unsetAll = () => {
  for (const key of ENV) delete process.env[key];
};

const configure = () => {
  process.env.DATABRICKS_HOST = "https://dbc-1234.cloud.databricks.com";
  process.env.DATABRICKS_TOKEN = "dapi-not-a-real-token";
  process.env.DATABRICKS_WAREHOUSE_ID = "abcd1234";
};

beforeEach(() => {
  unsetAll();
  setTransport(null);
  resetCost();
});

afterEach(() => {
  for (const key of ENV) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  setTransport(null);
});

describe("with no warehouse configured", () => {
  it("reports the snapshot mode and names what is missing", () => {
    const status = warehouseStatus();
    expect(status.mode).toBe("snapshot");
    expect(status.configured).toBe(false);
    expect(status.reason).toContain("DATABRICKS_HOST");
    expect(status.reason).toContain("DATABRICKS_TOKEN");
    expect(status.reason).toContain("DATABRICKS_WAREHOUSE_ID");
  });

  it("returns the snapshot reason rather than an empty row set", async () => {
    const result = await runStatement("SELECT 1");
    expect(result.mode).toBe("snapshot");
    if (result.mode !== "snapshot") throw new Error("expected the snapshot");
    expect(result.reason).toContain("committed snapshot");
  });

  it("serves status and refuses a statement with 503, stating why", async () => {
    await withServer((app) => app.use("/api/warehouse", warehouseRouter()), async (base) => {
      const status = (await (await fetch(`${base}/api/warehouse/status`)).json()) as { mode: string; token_set: boolean };
      expect(status.mode).toBe("snapshot");
      expect(status.token_set).toBe(false);

      const statement = await fetch(`${base}/api/warehouse/statement`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ statement: "SELECT 1" }),
      });
      expect(statement.status).toBe(503);
      const body = (await statement.json()) as { mode: string; reason: string };
      expect(body.mode).toBe("snapshot");
      expect(body.reason.length).toBeGreaterThan(20);
    });
  });

  it("serves the modelled estimate, labelled, from the cost route", async () => {
    await withServer((app) => app.use("/api/warehouse", warehouseRouter()), async (base) => {
      const body = (await (await fetch(`${base}/api/warehouse/cost`)).json()) as {
        mode: string;
        source: string;
        live: unknown;
        estimate: { estimate: boolean; basis: string };
      };
      expect(body.mode).toBe("snapshot");
      expect(body.source).toContain("route meter");
      expect(body.live).toBeNull();
      expect(body.estimate.estimate).toBe(true);
      expect(body.estimate.basis).toContain("per returned row");
    });
  });
});

describe("what may be sent", () => {
  it("accepts a read", () => {
    expect(readOnly("SELECT 1")).toEqual({ ok: true });
    expect(readOnly("  with x as (select 1) select * from x")).toEqual({ ok: true });
    expect(readOnly("SHOW TABLES")).toEqual({ ok: true });
    expect(readOnly("DESCRIBE finance.journals")).toEqual({ ok: true });
  });

  it("refuses a write, an empty statement and a second statement", () => {
    for (const statement of ["DELETE FROM finance.journals", "INSERT INTO t VALUES (1)", "DROP TABLE t", "  "]) {
      const result = readOnly(statement);
      expect(result.ok).toBe(false);
    }
    const two = readOnly("SELECT 1; DELETE FROM t");
    expect(two.ok).toBe(false);
    if (!two.ok) expect(two.reason).toContain("one statement per call");
  });

  it("allows a trailing semicolon on a single statement", () => {
    expect(readOnly("SELECT 1;")).toEqual({ ok: true });
  });

  it("refuses a write hidden behind WITH, SELECT or a comment", () => {
    for (const statement of [
      "WITH x AS (SELECT 1) INSERT INTO t SELECT * FROM x",
      "/* note */ DELETE FROM t",
      "/* SELECT */ DROP TABLE t",
      "-- read\nCREATE TABLE t AS SELECT 1",
      "WITH x AS (SELECT 1) MERGE INTO t USING x ON t.id = x.id WHEN MATCHED THEN DELETE",
      "SELECT 1 /* ; */; DROP TABLE t",
    ]) {
      expect(readOnly(statement).ok, statement).toBe(false);
    }
  });

  it("does not mistake a literal, a quoted name or a column name for a write", () => {
    expect(readOnly("SELECT 'delete; drop' AS note, `update` FROM t")).toEqual({ ok: true });
    expect(readOnly("SELECT created_at, updated_by, replace(name, 'a', 'b') FROM t")).toEqual({ ok: true });
    expect(readOnly("-- comment\nSELECT 1")).toEqual({ ok: true });
    expect(readOnly("SHOW CREATE TABLE finance.journals")).toEqual({ ok: true });
  });
});

describe("with a warehouse configured", () => {
  it("accepts VOLT_DATABRICKS_WAREHOUSE, the name the ledger service already uses", () => {
    process.env.DATABRICKS_HOST = "https://dbc-1234.cloud.databricks.com";
    process.env.DATABRICKS_TOKEN = "dapi-not-a-real-token";
    process.env.VOLT_DATABRICKS_WAREHOUSE = "ledger-warehouse-id";
    const status = warehouseStatus();
    expect(status.mode).toBe("live");
    expect(status.warehouse_id_from).toBe("VOLT_DATABRICKS_WAREHOUSE");
  });

  it("prefers the seam's own name when both are set, and says which it read", () => {
    configure();
    process.env.VOLT_DATABRICKS_WAREHOUSE = "ledger-warehouse-id";
    expect(warehouseStatus().warehouse_id_from).toBe("DATABRICKS_WAREHOUSE_ID");
  });

  it("never returns the token, and redacts the host", () => {
    configure();
    const status = warehouseStatus();
    expect(status.mode).toBe("live");
    expect(status.token_set).toBe(true);
    expect(status.warehouse_id_set).toBe(true);
    expect(JSON.stringify(status)).not.toContain("dapi-not-a-real-token");
    expect(status.host).toBe("https://dbc-1234.…");
  });

  it("takes the origin from a pasted page URL, and says what it dropped", () => {
    // The URL in the address bar inside the workspace is a page, not the API base. Used whole, its
    // path swallows the API path and the workspace answers with its sign-in shell — which reads
    // exactly like a rejected token, and is not one.
    process.env.DATABRICKS_HOST = "https://dbc-1234.cloud.databricks.com/browse/folders/workspace?o=7474650650618223";
    process.env.DATABRICKS_TOKEN = "dapi-not-a-real-token";
    process.env.DATABRICKS_WAREHOUSE_ID = "warehouse-id";
    const status = warehouseStatus();
    expect(status.mode).toBe("live");
    expect(status.host_input).toContain("/browse/folders/workspace");
    expect(status.reason).toContain("https://dbc-1234.cloud.databricks.com");
    expect(status.reason).toContain("dropped");
  });

  it("sends a read to the statement API and maps rows onto their columns", async () => {
    configure();
    let sent = "";
    setTransport(async ({ url, token, body }) => {
      expect(url).toContain("/api/2.0/sql/statements");
      expect(token).toBe("dapi-not-a-real-token");
      sent = body;
      return {
        status: 200,
        json: {
          status: { state: "SUCCEEDED" },
          manifest: { schema: { columns: [{ name: "account" }, { name: "amount" }] } },
          result: { data_array: [["2000", "150.5"], ["2100", "10"]] },
        },
      };
    });

    const result = await runStatement("SELECT account, amount FROM finance.journals", 10);
    if (result.mode !== "live") throw new Error("expected a live result");
    expect(result.rows).toEqual([
      { account: "2000", amount: "150.5" },
      { account: "2100", amount: "10" },
    ]);
    expect(result.columns).toEqual(["account", "amount"]);
    const payload = JSON.parse(sent) as { warehouse_id: string; statement: string };
    expect(payload.warehouse_id).toBe("abcd1234");
    expect(payload.statement).toContain("SELECT account");
  });

  it("refuses a write before it leaves the process", async () => {
    configure();
    let called = false;
    setTransport(async () => {
      called = true;
      return { status: 200, json: {} };
    });
    await expect(runStatement("DELETE FROM finance.journals")).rejects.toThrow(/must start with/);
    expect(called).toBe(false);
  });

  it("reports a failed statement rather than an empty table", async () => {
    configure();
    setTransport(async () => ({
      status: 200,
      json: { status: { state: "FAILED", error: { message: "TABLE_OR_VIEW_NOT_FOUND" } } },
    }));
    await expect(runStatement("SELECT * FROM nowhere")).rejects.toThrow(/TABLE_OR_VIEW_NOT_FOUND/);
  });

  it("serves billing cost when the warehouse answers", async () => {
    configure();
    setTransport(async ({ body }) => {
      expect(body).toContain("system.billing.usage");
      return {
        status: 200,
        json: {
          status: { state: "SUCCEEDED" },
          manifest: { schema: { columns: [{ name: "usage_date" }, { name: "dbus" }, { name: "list_cost" }] } },
          result: { data_array: [["2026-12-07", "12.5", "6.40"]] },
        },
      };
    });
    await withServer((app) => app.use("/api/warehouse", warehouseRouter()), async (base) => {
      const body = (await (await fetch(`${base}/api/warehouse/cost`)).json()) as {
        mode: string;
        source: string;
        live: { rows: unknown[] } | null;
      };
      expect(body.mode).toBe("live");
      expect(body.source).toContain("system.billing.usage");
      expect(body.live?.rows).toHaveLength(1);
    });
  });

  it("shows no cost when the billing query fails, rather than an older one", async () => {
    configure();
    setTransport(async () => ({ status: 500, json: { message: "warehouse unavailable" } }));
    await withServer((app) => app.use("/api/warehouse", warehouseRouter()), async (base) => {
      const response = await fetch(`${base}/api/warehouse/cost`);
      expect(response.status).toBe(502);
      const body = (await response.json()) as { mode: string; note: string };
      expect(body.mode).toBe("live");
      expect(body.note).toContain("rather than an older one");
    });
  });
});
