/** The schema map's 424 names what the warehouse answered (Rakesh saw only "Unity Catalog did not answer"). */
import express from "express";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { financeRouter } from "../server/finance.js";
import { setTransport } from "../server/warehouse.js";

describe("GET /api/finance/schema on a failing warehouse", () => {
  beforeEach(() => {
    process.env.DATABRICKS_HOST = "https://dbc-1234.cloud.databricks.com";
    process.env.DATABRICKS_TOKEN = "dapi-not-a-real-token";
    process.env.DATABRICKS_WAREHOUSE_ID = "warehouse-id";
  });
  afterEach(() => {
    setTransport(null);
    delete process.env.DATABRICKS_HOST; delete process.env.DATABRICKS_TOKEN; delete process.env.DATABRICKS_WAREHOUSE_ID;
  });
  it("names the API's own reason when the warehouse answers HTTP 400 (Rakesh, 2026-12-12)", async () => {
    setTransport(async () => ({ status: 400, json: { error_code: "INVALID_PARAMETER_VALUE", message: "Catalog 'workspace' is not accessible" } }));
    const app = express().use("/api/finance", financeRouter());
    const server = app.listen(0);
    try {
      const r = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/finance/schema?live=1`);
      expect(r.status).toBe(424);
      const body = (await r.json()) as { error: string };
      expect(body.error).toBe("Unity Catalog did not answer: the warehouse refused the statement: HTTP 400 (INVALID_PARAMETER_VALUE: Catalog 'workspace' is not accessible)");
    } finally {
      server.close();
    }
  });

  it("opens from the snapshot by default and never calls the warehouse for it", async () => {
    let calls = 0;
    setTransport(async () => { calls++; return { status: 400, json: null }; });
    const app = express().use("/api/finance", financeRouter());
    const server = app.listen(0);
    try {
      const r = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/finance/schema`);
      expect(r.status).toBe(200);
      const body = (await r.json()) as { mode: string };
      expect(["snapshot", "none"]).toContain(body.mode);
      expect(calls).toBe(0);
    } finally {
      server.close();
    }
  });

  it("puts the warehouse's message in the error the screen shows", async () => {
    setTransport(async () => ({ status: 200, json: { status: { state: "FAILED", error: { message: "[INSUFFICIENT_PERMISSIONS] USE CATALOG on workspace" } } } }));
    const app = express().use("/api/finance", financeRouter());
    const server = app.listen(0);
    try {
      const r = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/finance/schema?live=1`);
      expect(r.status).toBe(424);
      const body = (await r.json()) as { error: string };
      expect(body.error).toBe("Unity Catalog did not answer: [INSUFFICIENT_PERMISSIONS] USE CATALOG on workspace");
    } finally {
      server.close();
    }
  });
});

describe("GET /api/finance/coverage?view=design", () => {
  it("shows every product to a role that is scoped to fewer lines of business", async () => {
    const app = express().use((_req, res, next) => { res.locals.actor = "demo"; next(); }).use("/api/finance", financeRouter());
    const server = app.listen(0);
    try {
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/finance/coverage`;
      const scoped = (await (await fetch(base)).json()) as { rows: unknown[]; withheld: number };
      const design = (await (await fetch(`${base}?view=design`)).json()) as { rows: unknown[]; withheld: number; products_total: number };
      expect(scoped.withheld).toBeGreaterThan(0);
      expect(design.rows).toHaveLength(design.products_total);
      expect(design.withheld).toBe(0);
    } finally {
      server.close();
    }
  });
});
