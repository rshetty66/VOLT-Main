import express from "express";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { beforeEach, describe, expect, it } from "vitest";
import { auditRouter, readTrail, record, resetAudit, tail, trail, verify } from "../server/audit";

const withServer = async (mount: (app: express.Express) => void, run: (base: string) => Promise<void>) => {
  const app = express();
  mount(app);
  const server = app.listen(0);
  const { port } = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
};

const tempTrail = (): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "volt-trail-"));
  return path.join(dir, "audit-trail.jsonl");
};

const writeTrail = (file: string, entries: unknown[]): void => {
  fs.writeFileSync(file, entries.map((entry) => `${JSON.stringify(entry)}\n`).join(""), "utf8");
};

beforeEach(() => {
  resetAudit();
});

describe("the trail on disk", () => {
  it("reads back a trail it wrote, and the chain still holds", () => {
    const file = tempTrail();
    record({ actor: "group.controller", role: "group-controller", action: "propose", object: "WI-0001" });
    record({ actor: "group.controller", role: "group-controller", action: "approve", object: "WI-0001" });
    const entries = tail(10).reverse();
    writeTrail(file, entries);

    const read = readTrail(file);
    expect(read.entries).toHaveLength(2);
    expect(read.brokenAt).toBeNull();
    expect(read.entries[1].prev).toBe(read.entries[0].hash);
  });

  it("names the entry where an edited file stops holding", () => {
    const file = tempTrail();
    record({ actor: "group.controller", role: "group-controller", action: "propose", object: "WI-0001" });
    record({ actor: "group.controller", role: "group-controller", action: "approve", object: "WI-0001" });
    const entries = tail(10).reverse();
    entries[0].detail = "edited after the fact";
    writeTrail(file, entries);

    const read = readTrail(file);
    expect(read.brokenAt).toBe(1);
  });

  it("names the entry where one line was removed", () => {
    const file = tempTrail();
    for (let index = 0; index < 3; index += 1) {
      record({ actor: "group.controller", role: "group-controller", action: "comment", object: `WI-000${index}` });
    }
    const entries = tail(10).reverse();
    writeTrail(file, [entries[0], entries[2]]);

    const read = readTrail(file);
    expect(read.entries).toHaveLength(2);
    // The gap is found at the entry that arrives out of order, which is the one removed around.
    expect(read.brokenAt).toBe(3);
  });

  it("returns an empty trail for a file that is not there, rather than failing", () => {
    const read = readTrail(path.join(os.tmpdir(), "volt-trail-not-there", "audit-trail.jsonl"));
    expect(read.entries).toEqual([]);
    expect(read.brokenAt).toBeNull();
  });

  it("stops at a half-written last line instead of calling it tampering", () => {
    const file = tempTrail();
    record({ actor: "group.controller", role: "group-controller", action: "propose", object: "WI-0001" });
    const entries = tail(10).reverse();
    fs.writeFileSync(file, `${JSON.stringify(entries[0])}\n{"seq":2,"at":"2026-`, "utf8");
    const read = readTrail(file);
    expect(read.entries).toHaveLength(1);
    expect(read.brokenAt).toBeNull();
  });
});

describe("what the trail states about itself", () => {
  it("says where it is kept and what that survives", () => {
    const state = trail();
    expect(state.note.length).toBeGreaterThan(20);
    if (!state.durable) {
      expect(state.path).toBeNull();
      expect(state.survives_redeploy).toBe(false);
      expect(state.note).toMatch(/survive/);
    } else {
      expect(state.path).toContain("audit-trail.jsonl");
      expect(state.loaded_at_boot).toBeGreaterThanOrEqual(0);
    }
  });

  it("reports durability and the chain on the audit payload", async () => {
    record({ actor: "group.controller", role: "group-controller", action: "propose", object: "WI-0001" });
    await withServer((app) => app.use("/api/audit", auditRouter()), async (base) => {
      const body = (await (await fetch(`${base}/api/audit?limit=5`)).json()) as {
        chain: { ok: boolean };
        durability: { durable: boolean; note: string; survives_redeploy: boolean };
        entries: unknown[];
      };
      expect(body.chain.ok).toBe(true);
      expect(body.entries).toHaveLength(1);
      expect(body.durability.note.length).toBeGreaterThan(20);
      expect(typeof body.durability.survives_redeploy).toBe("boolean");
    });
  });

  it("keeps the chain verifiable after entries are read back", () => {
    record({ actor: "group.controller", role: "group-controller", action: "propose", object: "WI-0001" });
    record({ actor: "group.controller", role: "group-controller", action: "approve", object: "WI-0001" });
    expect(verify()).toMatchObject({ ok: true, entries: 2, brokenAt: null });
  });
});
