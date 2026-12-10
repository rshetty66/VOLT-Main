/** FIM & lineage > Dataset grid (data catalog layout, Rakesh 2026-12-10). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { lineageStages } from "../shared/bankingEvents";
import { pipeline, traceRow } from "../shared/fimCatalog";
import { toRows } from "../src/components/BankingEvents";

const snap = JSON.parse(readFileSync(join(__dirname, "../server/knowledge/finance/finance.json"), "utf8"));
const rows = toRows(snap.lineage.flows, snap.coverage.rows);
const stages = lineageStages(rows);

describe("dataset grid pipeline", () => {
  it("has one stage per lineage column with its distinct values and full journal lines", () => {
    const p = pipeline(rows, stages);
    const total = rows.reduce((s, r) => s + r.journals, 0);
    expect(p).toHaveLength(stages.length);
    expect(p.find((s) => s.key === "event")?.values).toBe(new Set(rows.map((r) => r.event)).size);
    expect(p.every((s) => s.journals <= total && s.linked > 0 && s.linked <= 1)).toBe(true);
    expect(p.every((s) => s.top !== "")).toBe(true);
  });

  it("traces one row through every stage, with Dr/Cr at the rule", () => {
    const r = rows[0];
    const hops = traceRow(r, stages);
    expect(hops).toHaveLength(stages.length);
    expect(hops.find((h) => h.label === stages.find((s) => s.key === "fpr")!.label)?.note).toBe(`Dr ${r.dr} / Cr ${r.cr}`);
  });
});
