import express from "express";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import {
  auditArchitecture,
  referenceArchitecture,
  referenceArchitectureRouter,
} from "../server/referenceArchitecture";

const data = referenceArchitecture()!;

describe("the reference architecture payload", () => {
  it("is present and names the framework it follows", () => {
    expect(data).toBeTruthy();
    expect(data.framework).toBe("DFRA six layers");
    expect(data.blurb.length).toBeGreaterThan(40);
    expect(data.source).toContain("knowledge/gsib");
  });

  it("carries the four rails, in flow order, each with tiles", () => {
    for (const rail of ["src", "ing", "ppl", "cons"] as const) {
      const boxes = data.rails[rail];
      expect(boxes.length).toBeGreaterThan(0);
      for (const box of boxes) {
        expect(box.box.length).toBeGreaterThan(0);
        expect(box.tiles.length).toBeGreaterThan(0);
      }
    }
  });

  it("gives every tile a citation, so nothing on screen is unsourced", () => {
    const tiles = [
      ...data.top.flatMap((group) => group.tiles),
      ...Object.values(data.rails).flatMap((boxes) => boxes.flatMap((box) => box.tiles)),
    ];
    expect(tiles.length).toBeGreaterThan(10);
    for (const tile of tiles) {
      expect(Array.isArray(tile.cite)).toBe(true);
      expect(tile.cite!.length).toBeGreaterThan(0);
      expect(tile.long.length).toBeGreaterThan(20);
    }
  });

  it("names a medallion stage and keeps bronze, silver and gold in order", () => {
    expect(Object.keys(data.medallion)).toEqual(["Bronze", "Silver", "Gold"]);
    for (const entry of Object.values(data.medallion)) {
      expect(entry.s.length).toBeGreaterThan(5);
      expect(entry.long.length).toBeGreaterThan(40);
    }
  });

  it("states the six DFRA layers, each with what it has, what it lacks and a proof", () => {
    expect(data.layers.length).toBe(6);
    expect(data.layers.map((layer) => layer.p)).toEqual([
      "Foundation",
      "Data",
      "Intelligence",
      "Process & Automation",
      "Experience",
      "Trust & Governance",
    ]);
    for (const layer of data.layers) {
      expect(layer.have.length).toBeGreaterThan(0);
      expect(layer.proof.length).toBeGreaterThan(0);
      for (const row of layer.proof) expect(row.value.length).toBeGreaterThan(0);
    }
  });
});

describe("the numbers agree with what the console already states", () => {
  it("reports the warehouse's rule and gate counts, not the registry's row counts", () => {
    // The CFO strip reads these from the finance snapshot; two numbers for one thing is a defect.
    expect(data.totals.rules).toBe(84);
    expect(data.totals.gates).toBe(67);
    expect(data.totals.registry_rule_rows).toBe(75);
  });

  it("reports FIM coverage that adds up", () => {
    expect(data.totals.fim_lines).toBe(152);
    expect(data.totals.fim_lines_in_use).toBeLessThan(data.totals.fim_lines);
    expect(data.totals.fim_lines - data.totals.fim_lines_in_use).toBe(75);
  });

  it("reports the book the products and events imply", () => {
    expect(data.totals.products).toBe(26);
    expect(data.totals.events).toBe(394);
    expect(data.totals.stages).toBe(10);
    expect(data.totals.consumers).toBe(8);
    expect(data.totals.posted_products + data.totals.design_only_products).toBe(data.totals.products);
  });

  it("feeds eight consumers, each with a count under the taxonomy total", () => {
    const consumers = data.rails.cons.flatMap((box) => box.tiles);
    expect(consumers.length).toBe(8);
    for (const tile of consumers) {
      expect(tile.count).toBeGreaterThan(0);
      expect(tile.count!).toBeLessThanOrEqual(data.totals.fim_lines);
    }
  });
});

describe("auditArchitecture", () => {
  it("passes the payload it was built from", () => {
    expect(auditArchitecture(data)).toEqual([]);
  });

  it("catches a tile with no source and a layer with no proof", () => {
    const broken = {
      ...data,
      rails: {
        ...data.rails,
        src: [{ box: "Empty", ic: "x", tiles: [{ n: "Unsourced", ic: "x", long: "a tile with nothing behind it", cite: [] }] }],
      },
      layers: data.layers.map((layer, index) =>
        index === 0 ? { ...layer, proof: [], have: [] } : layer,
      ),
    };
    const warnings = auditArchitecture(broken);
    expect(warnings.some((w) => w.includes("Unsourced"))).toBe(true);
    expect(warnings.some((w) => w.includes("Foundation"))).toBe(true);
  });
});

describe("the reference architecture route", () => {
  const withServer = async (run: (base: string) => Promise<void>) => {
    const app = express();
    app.use("/api/gsib", referenceArchitectureRouter());
    const server = app.listen(0);
    const { port } = server.address() as AddressInfo;
    try {
      await run(`http://127.0.0.1:${port}`);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  };

  it("serves the architecture with no warnings against itself", async () => {
    await withServer(async (base) => {
      const response = await fetch(`${base}/api/gsib/reference-architecture`);
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.rails.src.length).toBeGreaterThan(0);
      expect(body.layers.length).toBe(6);
      expect(body.warnings).toEqual([]);
    });
  });
});
