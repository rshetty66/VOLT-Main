/**
 * The eval runner: npm run eval [-- --live] [--brief <id>] [--timeout <seconds>] [--check]
 *
 * Runs the golden set in evals/briefs.json through the real pipeline and writes one record per brief to
 * evals/runs/<stamp>-<mode>.jsonl, then prints the scorecard and its change against the previous run of the same mode.
 *
 * Demo mode is the default and needs no credentials: it exercises routing, the Skill Finder, benchmarks and workflow
 * sequencing for real, and labels every record "demo" so it is never compared with a live run. Live mode is opt-in
 * (--live, with ANTHROPIC_API_KEY set) and spends tokens: it asks everything the demo run cannot, so it is the mode a
 * release is gated on. --check exits 1 when the gate rate falls, an uncited or dangling citation rises, or a run errors.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadConsoleEnv } from "../server/env.js";
import { loadCatalog } from "../server/catalog.js";
import { runDemo } from "../server/demo.js";
import { getSession, runLive } from "../server/orchestrator.js";
import { ORCHESTRATOR_LANE, type VoltEvent } from "../shared/events.js";
import { collectRun, deltas, meanOf, parseSuite, scoreRun, type EvalBrief, type Scorecard, type Summary } from "../shared/eval.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const EVALS_DIR = path.resolve(here, "..", "evals");
const RUNS_DIR = path.join(EVALS_DIR, "runs");

interface Options {
  live: boolean;
  briefs: string[];
  timeoutMs: number;
  check: boolean;
}

function usage(): never {
  console.log(
    [
      "",
      "Usage: npm run eval -- [options]",
      "",
      "  --live             run against the model (needs ANTHROPIC_API_KEY); default is offline demo mode",
      "  --brief <id>       run only these briefs (repeatable, or comma separated)",
      "  --timeout <secs>   per-brief time limit, default 240",
      "  --check            exit 1 on a regression against the previous run of the same mode",
      "",
    ].join("\n"),
  );
  process.exit(2);
}

function parseArgs(argv: string[]): Options {
  const opts: Options = { live: false, briefs: [], timeoutMs: 240_000, check: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") usage();
    else if (arg === "--live") opts.live = true;
    else if (arg === "--check") opts.check = true;
    else if (arg === "--brief") opts.briefs.push(...(argv[++i] ?? "").split(",").filter(Boolean));
    else if (arg === "--timeout") opts.timeoutMs = Math.max(10, Number(argv[++i])) * 1000;
    else usage();
  }
  return opts;
}

function loadBriefs(ids: string[]): EvalBrief[] {
  const suite = parseSuite(JSON.parse(readFileSync(path.join(EVALS_DIR, "briefs.json"), "utf8")));
  if (!ids.length) return suite.briefs;
  const unknown = ids.filter((id) => !suite.briefs.some((b) => b.id === id));
  if (unknown.length) {
    console.error(`evals: no such brief: ${unknown.join(", ")}`);
    process.exit(2);
  }
  return suite.briefs.filter((b) => ids.includes(b.id));
}

/** One brief through the pipeline. The answer is the lead lane's final text; a run that only spoke elsewhere is scored on its longest lane rather than on nothing. */
async function runOne(catalog: ReturnType<typeof loadCatalog>, brief: EvalBrief, opts: Options): Promise<{ card: Scorecard; answer: string }> {
  const events: VoltEvent[] = [];
  const signal = AbortSignal.timeout(opts.timeoutMs);
  const startedAt = Date.now();
  const request = { prompt: brief.brief, demo: !opts.live, projectId: undefined as string | undefined };
  try {
    if (opts.live) await runLive(catalog, request, getSession(), (e) => events.push(e), signal);
    else await runDemo(catalog, request, (e) => events.push(e), signal);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    events.push({ type: "error", lane: ORCHESTRATOR_LANE, message });
  }
  const collected = collectRun(events);
  const lanes = Object.entries(collected.byLane);
  const answer = collected.byLane[ORCHESTRATOR_LANE] || lanes.sort((a, b) => b[1].length - a[1].length)[0]?.[1] || "";
  const mode = opts.live ? "live" : "demo";
  return { card: scoreRun({ brief, mode, answer, durationMs: Date.now() - startedAt, collected }), answer };
}

const pad = (value: string | number, width: number) => String(value).padEnd(width);
const num = (value: number | null) => (value === null || !Number.isFinite(value) ? "-" : String(Math.round(value * 100) / 100));

function printCards(cards: Scorecard[]) {
  console.log("");
  console.log([pad("brief", 30), pad("tier", 11), pad("words", 6), pad("src", 4), pad("gates", 6), pad("dangle", 7), pad("uncited", 8), pad("cover", 6), pad("tok$", 7), pad("ms", 7)].join(""));
  for (const c of cards) {
    const label = c.errored ? `${c.briefId} !` : c.briefId;
    console.log([pad(label.slice(0, 29), 30), pad(c.tier, 11), pad(c.words, 6), pad(c.sources, 4), pad(`${c.gatesPassed}/${c.gatesTotal}`, 6), pad(c.dangling, 7), pad(c.uncitedFigures, 8), pad(num(c.coverage), 6), pad(num(c.costUsd), 7), pad(c.durationMs, 7)].join(""));
  }
}

function printSummary(summary: Summary, before: Summary | null, note = "none for this mode yet, so there is no change to report") {
  console.log("");
  console.log(`summary: ${summary.runs} runs, ${summary.errored} errored, gate rate ${num(summary.gateRate)}, ${summary.sources} sources, ${summary.cited} citations, ${summary.dangling} dangling, ${summary.uncitedFigures} uncited figures, $${num(summary.costUsd)}`);
  if (!before) {
    console.log(`baseline: ${note}`);
    return;
  }
  console.log("change against the previous run of this mode:");
  for (const d of deltas(before, summary)) {
    if (d.change === null || d.change === 0) continue;
    console.log(`  ${pad(d.metric, 16)} ${num(d.before)} -> ${num(d.after)}  (${d.change > 0 ? "+" : ""}${num(d.change)})`);
  }
}

/** The newest stored run of a mode, as a summary and the brief ids it covered. Read before the new file is written. */
function previousRun(mode: string): { summary: Summary; ids: string[] } | null {
  if (!existsSync(RUNS_DIR)) return null;
  const files = readdirSync(RUNS_DIR).filter((f) => f.endsWith(`-${mode}.jsonl`)).sort();
  if (!files.length) return null;
  try {
    const lines = readFileSync(path.join(RUNS_DIR, files[files.length - 1]), "utf8").split("\n").filter(Boolean);
    const cards = lines.map((l) => JSON.parse(l).card as Scorecard);
    return { summary: meanOf(cards), ids: cards.map((c) => c.briefId) };
  } catch {
    return null;
  }
}

/** Totals are only comparable across the same briefs: a subset run and a full run measure different questions. */
const sameBriefs = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join(",") === [...b].sort().join(",");

/** A regression is a fall in the gate rate, or a rise in uncited or dangling citations, or a new error. */
function regressions(before: Summary | null, after: Summary): string[] {
  if (!before) return [];
  const out: string[] = [];
  if (before.gateRate !== null && after.gateRate !== null && after.gateRate < before.gateRate) out.push(`gate rate fell from ${num(before.gateRate)} to ${num(after.gateRate)}`);
  if (after.dangling > before.dangling) out.push(`dangling citations rose from ${before.dangling} to ${after.dangling}`);
  if (after.uncitedFigures > before.uncitedFigures) out.push(`uncited figures rose from ${before.uncitedFigures} to ${after.uncitedFigures}`);
  if (after.errored > before.errored) out.push(`errored runs rose from ${before.errored} to ${after.errored}`);
  return out;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.live) {
    loadConsoleEnv();
    if (!process.env.ANTHROPIC_API_KEY) {
      console.error("evals: --live needs ANTHROPIC_API_KEY. Run without --live for the offline demo scorecard.");
      process.exit(2);
    }
  }
  const catalog = loadCatalog();
  const briefs = loadBriefs(opts.briefs);
  const mode = opts.live ? "live" : "demo";
  const known = previousRun(mode);
  const before = known && sameBriefs(known.ids, briefs.map((b) => b.id)) ? known.summary : null;
  console.log(`evals: ${briefs.length} briefs, ${mode} mode, ${Math.round(opts.timeoutMs / 1000)}s per brief`);
  if (mode === "demo") console.log("demo mode: routing, tools and workflow sequencing are real, the prose and its sources are simulated, so these gates are not evidence of live quality. Gate a release on --live.");
  const results: { card: Scorecard; answer: string }[] = [];
  for (const brief of briefs) {
    process.stdout.write(`  running ${brief.id} ... `);
    const one = await runOne(catalog, brief, opts);
    results.push(one);
    console.log(`${one.card.gatesPassed}/${one.card.gatesTotal} gates, ${one.card.words} words, ${one.card.durationMs}ms`);
  }
  const cards = results.map((r) => r.card);
  const summary = meanOf(cards);
  printCards(cards);
  printSummary(summary, before, known ? `the previous run covered ${known.ids.length} different briefs, so no change is reported` : undefined);
  mkdirSync(RUNS_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const file = path.join(RUNS_DIR, `${stamp}-${mode}.jsonl`);
  writeFileSync(file, results.map((r) => JSON.stringify({ briefId: r.card.briefId, card: r.card, answer: r.answer })).join("\n") + "\n");
  console.log(`\nwrote ${path.relative(process.cwd(), file)}`);
  const fell = regressions(before, summary);
  if (fell.length) {
    console.log(`\nregressions:\n${fell.map((r) => `  - ${r}`).join("\n")}`);
    if (opts.check) process.exit(1);
  }
  if (summary.errored && opts.check) process.exit(1);
}

await main();
