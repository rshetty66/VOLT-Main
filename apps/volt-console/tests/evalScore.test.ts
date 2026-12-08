import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { collectRun, deltas, meanOf, parseSuite, scoreRun, type EvalBrief } from "../shared/eval";
import type { VoltEvent } from "../shared/events";
import type { SourceRecord } from "../shared/research";

const brief = (id: string, family = "close-and-coa"): EvalBrief => ({ id, family, brief: "Design a chart of accounts", catches: "invented account codes" });

const source = (key: string, type: string): SourceRecord => ({ key, title: `Source ${key}`, publisher: "APQC", date: "n/d", type, authority: 7 });

describe("the eval brief set", () => {
  it("loads from the repo, with unique ids across every family", () => {
    const raw = readFileSync(path.join(__dirname, "..", "evals", "briefs.json"), "utf8");
    const suite = parseSuite(JSON.parse(raw));
    expect(suite.briefs.length).toBeGreaterThanOrEqual(16);
    expect(new Set(suite.briefs.map((b) => b.id)).size).toBe(suite.briefs.length);
    expect(new Set(suite.briefs.map((b) => b.family)).size).toBeGreaterThanOrEqual(4);
    expect(suite.briefs.every((b) => b.brief.trim().length > 40 && b.catches.trim().length > 10)).toBe(true);
  });

  it("refuses a suite with a duplicate id or an empty brief", () => {
    expect(() => parseSuite({ briefs: [brief("a"), brief("a")] })).toThrow(/duplicate/i);
    expect(() => parseSuite({ briefs: [{ ...brief("b"), brief: "  " }] })).toThrow(/brief/i);
    expect(() => parseSuite({ briefs: [] })).toThrow(/brief/i);
  });
});

describe("collectRun", () => {
  it("keeps each lane's text, and a reset replaces what was there", () => {
    const events: VoltEvent[] = [
      { type: "run_start", runId: "r", sessionId: "s", mode: "live", model: "m", kind: "orchestrate", title: "t" },
      { type: "research", tier: "DEEP" },
      { type: "text_delta", lane: "rudra", text: "first draft" },
      { type: "text_reset", lane: "rudra" },
      { type: "text_delta", lane: "rudra", text: "the rewrite" },
      { type: "text_delta", lane: "toolu_1", text: "a specialist" },
    ];
    const got = collectRun(events);
    expect(got.byLane.rudra).toBe("the rewrite");
    expect(got.byLane.toolu_1).toBe("a specialist");
    expect(got.tier).toBe("DEEP");
  });

  it("records sources once, sums usage, and counts tool calls, errors and fallbacks", () => {
    const events: VoltEvent[] = [
      { type: "source", record: source("S01", "client input") },
      { type: "source", record: source("S02", "benchmark table") },
      { type: "source", record: source("S02", "benchmark table") },
      { type: "tool_call", lane: "rudra", callId: "1", name: "consult_agent", input: {} },
      { type: "tool_call", lane: "rudra", callId: "2", name: "apqc_benchmark", input: {} },
      { type: "tool_result", lane: "rudra", callId: "2", name: "apqc_benchmark", summary: "ok" },
      { type: "tool_result", lane: "rudra", callId: "3", name: "create_file", summary: "boom", isError: true },
      { type: "usage", lane: "rudra", inputTokens: 100, outputTokens: 20, cacheReadTokens: 0, model: "claude-opus", costUsd: 0.5 },
      { type: "usage", lane: "rudra", inputTokens: 50, outputTokens: 10, cacheReadTokens: 0, model: "claude-sonnet", costUsd: 0.25 },
      { type: "fallback", lane: "rudra", from: "gpt-6", to: "claude-sonnet" },
      { type: "error", lane: "rudra", message: "provider refused" },
    ];
    const got = collectRun(events);
    expect(got.sources.map((s) => s.key)).toEqual(["S01", "S02"]);
    expect(got.usage.reduce((n, u) => n + u.costUsd, 0)).toBe(0.75);
    expect(got.usage.map((u) => u.model)).toEqual(["claude-opus", "claude-sonnet"]);
    expect(got.toolCalls).toHaveLength(2);
    expect(got.toolErrors).toBe(1);
    expect(got.fallbacks).toBe(1);
    expect(got.errors).toEqual(["provider refused"]);
  });

  it("survives an empty event list", () => {
    const got = collectRun([]);
    expect(got.byLane).toEqual({});
    expect(got.tier).toBeNull();
    expect(got.sources).toEqual([]);
    expect(got.toolErrors).toBe(0);
  });
});

describe("scoreRun", () => {
  const facts = (answer: string, tier: "STANDARD" | "DEEP" | "QUICK" = "DEEP") => ({
    brief: brief("coa-01"),
    mode: "live" as const,
    answer,
    durationMs: 1234,
    collected: {
      byLane: { rudra: answer },
      tier,
      sources: [source("S01", "client input"), source("S02", "benchmark table")],
      usage: [{ model: "claude-sonnet", inputTokens: 10, outputTokens: 5, costUsd: 0.3 }],
      toolCalls: [{ name: "apqc_benchmark", isError: false }],
      toolText: "",
      toolErrors: 0,
      fallbacks: 0,
      errors: [] as string[],
    },
  });

  it("passes the gates on a draft that cites the register, labels confidence and names its residue", () => {
    const answer = [
      "# Chart of accounts",
      "The account 110140 is a loan asset [S01], with the benchmark at 4.2 days [S02] (Confidence: HIGH, as of 2026-11).",
      "The close runs at 9 days [S01] (Confidence: MEDIUM, as of 2026-10).",
      "The overlay is 8 million [S02] (Confidence: LOW, as of 2026-09).",
      "## Contradictions and tensions",
      "None identified.",
      "## Residue",
      "Nothing to report.",
      "## Scope and method",
      "Deep.",
      "## Gaps and limitations",
      "No client ledger was supplied.",
    ].join("\n");
    const card = scoreRun(facts(answer));
    expect(card.dangling).toBe(0);
    expect(card.sources).toBe(2);
    expect(card.sourceTypes).toBe(2);
    expect(card.gatesTotal).toBe(7);
    expect(card.failedGates).toEqual([]);
    expect(card.errored).toBe(false);
    expect(card.costUsd).toBe(0.3);
    expect(card.words).toBeGreaterThan(20);
  });

  it("fails G1 when the draft cites a key the tools never returned", () => {
    const card = scoreRun(facts("The rule debits 110140 and credits 130110 [S07] (Confidence: HIGH, as of 2026-11)."));
    expect(card.dangling).toBe(1);
    expect(card.failedGates).toContain("G1");
  });

  it("counts figures stated with no key and no tag", () => {
    const card = scoreRun(facts("Close takes 4.2 days at this client, and the team spends 38% of its time on it."));
    expect(card.uncitedFigures).toBeGreaterThanOrEqual(1);
  });

  it("fails G7 when no tool result of the run contained the figure", () => {
    expect(scoreRun(facts("The close runs at 9 days, which is slow.")).failedGates).toContain("G7");
  });

  it("passes G7 when the figure came back from a tool", () => {
    const f = facts("The close runs at 9 days, which is slow.");
    f.collected.toolText = "close_report: 9 days end to end";
    expect(scoreRun(f).failedGates).not.toContain("G7");
  });

  it("gates nothing on a QUICK ask, and reports no gate rate rather than a false 100 percent", () => {
    const card = scoreRun(facts("A short answer.", "QUICK"));
    expect(card.gatesTotal).toBe(0);
    expect(meanOf([card]).gateRate).toBeNull();
  });

  it("marks a run errored when the pipeline emitted an error", () => {
    const f = facts("text");
    f.collected.errors = ["model refused"];
    expect(scoreRun(f).errored).toBe(true);
  });
});

describe("the suite summary", () => {
  const cards = () => [
    scoreRun({
      brief: brief("a"),
      mode: "live",
      answer: "One [S01] (Confidence: HIGH, as of 2026-11).",
      durationMs: 10,
      collected: { byLane: {}, tier: "DEEP", sources: [source("S01", "client input")], usage: [], toolCalls: [], toolText: "", toolErrors: 0, fallbacks: 0, errors: [] },
    }),
    scoreRun({
      brief: brief("b"),
      mode: "live",
      answer: "Two [S09].",
      durationMs: 20,
      collected: { byLane: {}, tier: "DEEP", sources: [], usage: [], toolCalls: [], toolText: "", toolErrors: 0, fallbacks: 0, errors: [] },
    }),
  ];

  it("averages words and reports the gate rate across runs", () => {
    const sum = meanOf(cards());
    expect(sum.runs).toBe(2);
    expect(sum.dangling).toBe(1);
    expect(sum.gateRate).toBeGreaterThan(0);
    expect(sum.gateRate).toBeLessThan(1);
  });

  it("reports the change per metric, and a null baseline as no change to compare", () => {
    const before = meanOf(cards());
    const after = meanOf([...cards(), cards()[0]]);
    const rows = deltas(before, after);
    const runs = rows.find((r) => r.metric === "runs");
    expect(runs?.change).toBe(1);
    expect(deltas(null, after).every((r) => r.change === null)).toBe(true);
  });
});
