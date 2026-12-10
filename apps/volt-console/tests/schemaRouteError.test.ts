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
  it("puts the warehouse's message in the error the screen shows", async () => {
    setTransport(async () => ({ status: 200, json: { status: { state: "FAILED", error: { message: "[INSUFFICIENT_PERMISSIONS] USE CATALOG on workspace" } } } }));
    const app = express().use("/api/finance", financeRouter());
    const server = app.listen(0);
    try {
      const r = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/finance/schema`);
      expect(r.status).toBe(424);
      const body = (await r.json()) as { error: string };
      expect(body.error).toBe("Unity Catalog did not answer: [INSUFFICIENT_PERMISSIONS] USE CATALOG on workspace");
    } finally {
      server.close();
    }
  });
});
