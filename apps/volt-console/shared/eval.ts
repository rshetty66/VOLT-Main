/**
 * The eval scorecard (URES-adjacent but deliberately mechanical): what one run did, in numbers that can be compared
 * across commits. Pure functions only, so the runner, the browser and the tests all compute the same score, and a
 * score can be recomputed from a stored record without spending a token.
 *
 * The gates themselves are not reimplemented here: a score calls `gatesFor`, the same set the run is held to.
 * A score that agreed with the gates by coincidence would be worthless as a regression check.
 */
import { classifyDepth, citedKeys, uncitedFigures, type SourceRecord, type Tier } from "./research.js";
import { gatesFor } from "./gates.js";
import { coverageReport } from "./coverage.js";
import type { RunMode, VoltEvent } from "./events.js";

/** One brief in the golden set: the ask, and the failure it exists to catch. */
export interface EvalBrief {
  id: string;
  family: string;
  brief: string;
  catches: string;
}

export interface EvalSuite {
  version: number;
  briefs: EvalBrief[];
}

export interface UsageLine {
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

export interface ToolLine {
  name: string;
  isError: boolean;
}

/** Everything a run told us through its event stream. Built by `collectRun`, so no caller has to walk events. */
export interface Collected {
  byLane: Record<string, string>;
  tier: Tier | null;
  sources: SourceRecord[];
  usage: UsageLine[];
  toolCalls: ToolLine[];
  /** Every tool result, flattened: the evidence G7 checks a stated figure against. */
  toolText: string;
  toolErrors: number;
  fallbacks: number;
  errors: string[];
}

export interface Scorecard {
  briefId: string;
  family: string;
  mode: RunMode;
  tier: Tier;
  words: number;
  sources: number;
  sourceTypes: number;
  cited: number;
  dangling: number;
  uncitedFigures: number;
  /** Share of the tool results' own vocabulary that survived into the answer: the consolidation ratio. */
  coverage: number;
  consults: number;
  toolCalls: number;
  toolErrors: number;
  gatesPassed: number;
  gatesTotal: number;
  failedGates: string[];
  costUsd: number;
  durationMs: number;
  errored: boolean;
}

/** The suite summary: the numbers a commit is judged on. `gateRate` is null when the runs gated nothing. */
export interface Summary {
  runs: number;
  words: number;
  sources: number;
  cited: number;
  dangling: number;
  uncitedFigures: number;
  /** Mean consolidation ratio across the run: 1 means nothing the tools returned was summarised away. */
  coverage: number;
  gatesPassed: number;
  gatesTotal: number;
  gateRate: number | null;
  costUsd: number;
  errored: number;
}

export interface Delta {
  metric: keyof Summary;
  before: number | null;
  after: number;
  change: number | null;
}

const METRICS: (keyof Summary)[] = [
  "runs",
  "words",
  "sources",
  "cited",
  "dangling",
  "uncitedFigures",
  "coverage",
  "gatesPassed",
  "gatesTotal",
  "gateRate",
  "costUsd",
  "errored",
];

/**
 * Folds a run's events into its final text per lane and the facts a score needs. `text_reset` replaces that lane's
 * text, which is how a rewritten draft replaces the first one on screen; a source is kept once by its key.
 */
export function collectRun(events: VoltEvent[]): Collected {
  const byLane: Record<string, string> = {};
  const sources: SourceRecord[] = [];
  const usage: UsageLine[] = [];
  const toolCalls: ToolLine[] = [];
  const errors: string[] = [];
  const toolText: string[] = [];
  let tier: Tier | null = null;
  let toolErrors = 0;
  let fallbacks = 0;
  for (const e of events) {
    switch (e.type) {
      case "text_delta":
        byLane[e.lane] = (byLane[e.lane] ?? "") + e.text;
        break;
      case "text_reset":
        byLane[e.lane] = "";
        break;
      case "research":
        tier = e.tier;
        break;
      case "source":
        if (!sources.some((s) => s.key === e.record.key)) sources.push(e.record);
        break;
      case "usage":
        usage.push({ model: e.model ?? "unknown", inputTokens: e.inputTokens, outputTokens: e.outputTokens, costUsd: e.costUsd ?? 0 });
        break;
      case "tool_call":
        toolCalls.push({ name: e.name, isError: false });
        break;
      case "tool_result":
        toolText.push(`${e.name}: ${e.summary}${e.data === undefined ? "" : ` ${JSON.stringify(e.data)}`}`);
        if (e.isError) {
          toolErrors += 1;
          const last = toolCalls.filter((t) => t.name === e.name).pop();
          if (last) last.isError = true;
        }
        break;
      case "fallback":
        fallbacks += 1;
        break;
      case "error":
        errors.push(e.message);
        break;
      default:
        break;
    }
  }
  return { byLane, tier, sources, usage, toolCalls, toolText: toolText.join("\n"), toolErrors, fallbacks, errors };
}

/** One run scored. The answer is scored against the tier the run was classified into, exactly as the gates do. */
export function scoreRun(facts: {
  brief: EvalBrief;
  mode: RunMode;
  answer: string;
  durationMs: number;
  collected: Collected;
}): Scorecard {
  const { brief, mode, answer, durationMs, collected } = facts;
  const tier = collected.tier ?? classifyDepth(brief.brief);
  const gates = gatesFor(answer, collected.sources, tier, collected.toolText);
  const cited = citedKeys(answer);
  const known = new Set(collected.sources.map((s) => s.key));
  return {
    briefId: brief.id,
    family: brief.family,
    mode,
    tier,
    words: answer.trim() ? answer.trim().split(/\s+/).length : 0,
    sources: collected.sources.length,
    sourceTypes: new Set(collected.sources.map((s) => s.type)).size,
    cited: cited.length,
    dangling: cited.filter((k) => !known.has(k)).length,
    uncitedFigures: uncitedFigures(answer).length,
    coverage: collected.toolText.trim() ? coverageReport([{ key: "tools", label: "tool results", text: collected.toolText }], answer, 24).rate : 1,
    consults: collected.toolCalls.filter((t) => t.name === "consult_agent").length,
    toolCalls: collected.toolCalls.length,
    toolErrors: collected.toolErrors,
    gatesPassed: gates.filter((g) => g.pass).length,
    gatesTotal: gates.length,
    failedGates: gates.filter((g) => !g.pass).map((g) => g.id),
    costUsd: Math.round(collected.usage.reduce((n, u) => n + u.costUsd, 0) * 10000) / 10000,
    durationMs,
    errored: collected.errors.length > 0 || answer.trim() === "",
  };
}

/** The suite summary. Averages scale by run count so two suites of different length stay comparable. */
export function meanOf(cards: Scorecard[]): Summary {
  const sum = (pick: (c: Scorecard) => number) => cards.reduce((n, c) => n + pick(c), 0);
  const runs = cards.length;
  const gatesPassed = sum((c) => c.gatesPassed);
  const gatesTotal = sum((c) => c.gatesTotal);
  return {
    runs,
    words: runs ? Math.round(sum((c) => c.words) / runs) : 0,
    sources: sum((c) => c.sources),
    cited: sum((c) => c.cited),
    dangling: sum((c) => c.dangling),
    uncitedFigures: sum((c) => c.uncitedFigures),
    // Records written before coverage existed have no value for it: average only the runs that do, and report
    // unknown as NaN so a comparison says nothing rather than inventing a fall.
    coverage: (() => {
      const known = cards.filter((c) => typeof c.coverage === "number" && Number.isFinite(c.coverage));
      return known.length ? Math.round((known.reduce((n, c) => n + c.coverage, 0) / known.length) * 1000) / 1000 : Number.NaN;
    })(),
    gatesPassed,
    gatesTotal,
    gateRate: gatesTotal ? Math.round((gatesPassed / gatesTotal) * 1000) / 1000 : null,
    costUsd: Math.round(sum((c) => c.costUsd) * 10000) / 10000,
    errored: cards.filter((c) => c.errored).length,
  };
}

/** The change per metric against a baseline. A missing baseline reports `change: null`, never a fake zero. */
export function deltas(before: Summary | null, after: Summary): Delta[] {
  const change = (a: number | null, b: number | null) =>
    a === null || b === null || !Number.isFinite(a) || !Number.isFinite(b) ? null : Math.round((b - a) * 1000) / 1000;
  return METRICS.map((metric) => ({
    metric,
    before: before ? before[metric] : null,
    after: after[metric] ?? 0,
    change: before ? change(before[metric], after[metric]) : null,
  }));
}

/** Validates a suite read from disk: a malformed brief set is an error, never a silently short eval run. */
export function parseSuite(value: unknown): EvalSuite {
  const suite = value as { version?: unknown; briefs?: unknown };
  if (!suite || !Array.isArray(suite.briefs) || suite.briefs.length === 0) throw new Error("evals: the suite has no briefs");
  const briefs = suite.briefs.map((raw, i) => {
    const b = raw as Partial<EvalBrief>;
    for (const field of ["id", "family", "brief", "catches"] as const) {
      if (typeof b[field] !== "string" || !(b[field] as string).trim()) throw new Error(`evals: brief ${i + 1} has no ${field}`);
    }
    return { id: b.id!.trim(), family: b.family!.trim(), brief: b.brief!.trim(), catches: b.catches!.trim() };
  });
  const seen = new Set<string>();
  for (const b of briefs) {
    if (seen.has(b.id)) throw new Error(`evals: duplicate brief id '${b.id}'`);
    seen.add(b.id);
  }
  return { version: typeof suite.version === "number" ? suite.version : 1, briefs };
}
