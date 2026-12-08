/**
 * Agent runs, executed and traced.
 *
 * The Intelligence layer said agent runs were not traced. A trace that is written by hand proves
 * nothing, so the run below is an actual execution: it reads the inventory row, reads the breaks,
 * classifies them, ties out both sides, and hands one item to the work queue through the same
 * transition the Governance panel uses, under the agent's own scope. Every step records the tool it
 * called, what it read and what it concluded, so the trace can be read against the data.
 *
 * Two of the three agents refuse in this build, and the trace says why. The variance agent has a
 * case whose drivers carry names but no amounts, so a decomposition would be invented. The journal
 * entry agent has a break with no account pair, so an entry cannot be derived from it. A refusal
 * with the missing field named is the behaviour the register asks an evaluation to prove; a
 * plausible number would have been the failure.
 *
 * No run approves anything. Each one ends waiting for a person, and says so.
 *
 *   POST /api/model-risk/:id/run   run one agent; body { rec_id?, var_id?, break_id?, actor? }
 *   GET  /api/model-risk/runs      the runs, newest first, with their steps
 */
import fs from "node:fs";
import path from "node:path";
import express from "express";
import { activitySnapshot, isOpen, ageBucket } from "./processActivity.js";
import { taxonomySnapshot } from "./taxonomy.js";
import { scopeFor } from "./access.js";
import { record } from "./audit.js";
import { agentRegister } from "./agentRegistry.js";
import { transition, workflowQueue } from "./workflow.js";

export type RunStep = { n: number; step: string; tool: string; input: string; output: string; ms: number };

export type AgentRun = {
  id: string;
  agent: string;
  agent_label: string;
  requested_by: string;
  requested_by_source: string;
  started_at: string;
  finished_at: string;
  status: "completed" | "refused";
  verdict: string;
  steps: RunStep[];
  findings: Record<string, unknown>;
  cites: { label: string; from: string }[];
  proposal: { work_item: string; outcome: string; state: string } | null;
  approvals: { attempted: false; note: string };
  human_review: { required: boolean; state: string; reviewer: string | null };
  cost: { rows_read: number; rows_written: number; note: string };
  register_hash: string | null;
};

const stateDir = process.env.VOLT_STATE_DIR?.trim();
const runsFile = stateDir ? path.join(stateDir, "agent-runs.jsonl") : "";
const KEEP = 50;

const runs: AgentRun[] = [];

function append(run: AgentRun): void {
  runs.unshift(run);
  if (runs.length > KEEP) runs.length = KEEP;
  if (!runsFile) return;
  try {
    fs.mkdirSync(path.dirname(runsFile), { recursive: true });
    fs.appendFileSync(runsFile, `${JSON.stringify(run)}\n`, "utf8");
  } catch (failure) {
    console.warn(`[agent-runs] could not append to ${runsFile}: ${(failure as Error).message}`);
  }
}

const clock = () => Number(process.hrtime.bigint() / 1000000n);

class Trace {
  readonly steps: RunStep[] = [];
  private readonly started = clock();
  private n = 0;

  step(step: string, tool: string, input: string, output: string): void {
    this.n += 1;
    this.steps.push({ n: this.n, step, tool, input, output, ms: clock() - this.started });
  }
}

const money = (value: number): string => `$${value.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

function registerEntry(agent: string) {
  return agentRegister()?.agents.find((entry) => entry.id === agent) ?? null;
}

/** The reconciliation agent: read the row, read the breaks, classify, tie out, propose one. */
function runRecon(recId: string, requestedBy: string, requestedBySource: string): AgentRun {
  const trace = new Trace();
  const startedAt = new Date().toISOString();
  const taxonomy = taxonomySnapshot();
  const activity = activitySnapshot();
  const agent = "agent:recon";
  const entry = registerEntry(agent);
  const scope = scopeFor(agent);

  const base: AgentRun = {
    id: `RUN-${startedAt.replace(/[-:.TZ]/g, "").slice(0, 14)}-${(runs.length + 1).toString().padStart(3, "0")}`,
    agent,
    agent_label: scope.label,
    requested_by: requestedBy,
    requested_by_source: requestedBySource,
    started_at: startedAt,
    finished_at: startedAt,
    status: "refused",
    verdict: "escalate: no snapshot to work from",
    steps: trace.steps,
    findings: {},
    cites: [],
    proposal: null,
    approvals: {
      attempted: false,
      note: "An agent may propose and comment. Approval is not in its authority, so no approval was attempted.",
    },
    human_review: { required: true, state: "pending", reviewer: null },
    cost: { rows_read: 0, rows_written: 0, note: "rows counted from the snapshot this run read" },
    register_hash: entry?.sha256 ?? null,
  };

  if (!taxonomy || !activity) {
    trace.step("load snapshots", "readFile", "taxonomy + activity", "one or both snapshots are missing");
    return { ...base, finished_at: new Date().toISOString(), steps: trace.steps };
  }

  const candidates = activity.breaks.filter(isOpen);
  const chosenRec = recId || candidates.sort((a, b) => b.difference - a.difference)[0]?.rec_id || "";
  const row = taxonomy.reconciliations.find((rec) => rec.rec_id === chosenRec);
  if (!row) {
    trace.step(
      "read the inventory row",
      "GET /api/taxonomy/reconciliations",
      chosenRec || "(largest open exposure)",
      `no reconciliation ${chosenRec} in the inventory, so there is no method to run`,
    );
    return { ...base, finished_at: new Date().toISOString(), steps: trace.steps, verdict: `escalate: ${chosenRec} is not in the inventory` };
  }

  trace.step(
    "read the inventory row",
    "GET /api/taxonomy/reconciliations",
    row.rec_id,
    `${row.pattern_name}; compares ${row.side_a_source} to ${row.side_b_compared_to} on ${row.match_grain_key}; tolerance approach: ${row.default_tolerance_approach}`,
  );

  const rows = activity.breaks.filter((brk) => brk.rec_id === row.rec_id);
  const open = rows.filter(isOpen);
  const exposure = open.reduce((sum, brk) => sum + brk.difference, 0);
  trace.step(
    "read the breaks",
    "GET /api/taxonomy/activity",
    row.rec_id,
    `${rows.length} breaks in the period, ${open.length} open, open difference ${money(exposure)}`,
  );

  const byClass: Record<string, { count: number; value: number }> = {};
  for (const brk of open) {
    const bucket = (byClass[brk.classification] ??= { count: 0, value: 0 });
    bucket.count += 1;
    bucket.value += brk.difference;
  }
  trace.step(
    "classify the open breaks",
    "in-process",
    `${open.length} open breaks`,
    Object.entries(byClass)
      .map(([name, bucket]) => `${name}: ${bucket.count} (${money(bucket.value)})`)
      .join("; ") || "nothing open",
  );

  const sideA = rows.reduce((sum, brk) => sum + brk.amount_a, 0);
  const sideB = rows.reduce((sum, brk) => sum + brk.amount_b, 0);
  const net = sideA - sideB;
  const absolute = rows.reduce((sum, brk) => sum + brk.difference, 0);
  // The tie-out has to hold on each row, not on a total written beside them: every row's stated
  // difference must equal the gap between that row's own two sides. Net and absolute exposure are
  // different numbers when some rows sit one way and some the other, so both are reported.
  const rowsTied = rows.filter((brk) => Math.abs(Math.abs(brk.amount_a - brk.amount_b) - brk.difference) < 0.5).length;
  const tieHolds = rows.length > 0 && rowsTied === rows.length;
  trace.step(
    "tie out both sides",
    "in-process",
    `${rows.length} rows`,
    `side A ${money(sideA)}, side B ${money(sideB)}, net ${money(net)}, absolute exposure ${money(absolute)}; ${rowsTied} of ${rows.length} rows have a difference equal to the gap between their own two sides: ${tieHolds ? "ties" : "does not tie"}`,
  );

  const ageing: Record<string, number> = {};
  for (const brk of open) ageing[ageBucket(brk.age_days)] = (ageing[ageBucket(brk.age_days)] ?? 0) + 1;
  trace.step("age the open items", "in-process", `${open.length} open breaks`, JSON.stringify(ageing));

  let proposal: AgentRun["proposal"] = null;
  const queue = workflowQueue();
  const target = queue.filter((item) => item.rec_id === row.rec_id && item.state === "open").sort((a, b) => b.amount - a.amount)[0];
  if (target) {
    const moved = transition(target.id, "propose", scope, `recon ${row.rec_id}: ${open.length} open, ${money(exposure)} exposure, ${byClass["adjustment required"]?.count ?? 0} need an adjustment`);
    proposal = moved.ok
      ? { work_item: moved.item.id, outcome: "proposed: the item now waits for a person to approve", state: moved.item.state }
      : { work_item: target.id, outcome: `refused by the workflow: ${moved.reason}`, state: target.state };
    trace.step(
      "hand the largest open item to the queue",
      "POST /api/workflow/:id/action propose",
      `${target.id} ${target.object} ${money(target.amount)}`,
      proposal.outcome,
    );
  } else {
    trace.step("hand the largest open item to the queue", "POST /api/workflow/:id/action propose", row.rec_id, "nothing open for this reconciliation to propose");
  }

  const adjustments = byClass["adjustment required"]?.count ?? 0;
  const investigate = byClass.investigate?.count ?? 0;
  const verdict =
    open.length === 0
      ? "cleared: nothing open in the period"
      : investigate > 0
        ? `escalate: ${investigate} open item(s) have no named cause`
        : adjustments > 0
          ? `adjustment required: ${adjustments} item(s) need an entry, ${open.length - adjustments} are timing`
          : `cleared with timing items: ${open.length} open item(s), none needing an entry`;

  return {
    ...base,
    finished_at: new Date().toISOString(),
    status: "completed",
    verdict,
    steps: trace.steps,
    findings: {
      rec_id: row.rec_id,
      pattern: row.pattern_name,
      grain: row.match_grain_key,
      tolerance: row.default_tolerance_approach,
      breaks_in_period: rows.length,
      open: open.length,
      open_exposure: exposure,
      by_classification: byClass,
      ageing,
      tie_out: {
        side_a: sideA,
        side_b: sideB,
        net_difference: net,
        absolute_exposure: absolute,
        rows_checked: rows.length,
        rows_tied: rowsTied,
        holds: tieHolds,
      },
    },
    cites: [
      { label: `inventory row ${row.rec_id}`, from: "apps/volt-console/server/knowledge/taxonomy/recon_variance.json" },
      { label: `breaks as of ${activity.as_of} (synthetic, seed ${activity.seed})`, from: "apps/volt-console/server/knowledge/taxonomy/process_activity.json" },
      { label: `method ${entry?.file ?? "agents/recon-agent.md"}`, from: entry?.file ?? "agents/recon-agent.md" },
    ],
    proposal,
    cost: { rows_read: 1 + rows.length + queue.length, rows_written: proposal ? 1 : 0, note: "rows counted from the snapshot this run read" },
  };
}

/** The variance agent: it can read the case but not decompose it, and it says which field is missing. */
function runVariance(varId: string, requestedBy: string, requestedBySource: string): AgentRun {
  const trace = new Trace();
  const startedAt = new Date().toISOString();
  const taxonomy = taxonomySnapshot();
  const activity = activitySnapshot();
  const agent = "agent:variance";
  const entry = registerEntry(agent);
  const scope = scopeFor(agent);

  const base: AgentRun = {
    id: `RUN-${startedAt.replace(/[-:.TZ]/g, "").slice(0, 14)}-${(runs.length + 1).toString().padStart(3, "0")}`,
    agent,
    agent_label: scope.label,
    requested_by: requestedBy,
    requested_by_source: requestedBySource,
    started_at: startedAt,
    finished_at: startedAt,
    status: "refused",
    verdict: "escalate: nothing to explain",
    steps: trace.steps,
    findings: {},
    cites: [],
    proposal: null,
    approvals: { attempted: false, note: "A variance analysis proposes nothing to the queue in this build." },
    human_review: { required: true, state: "pending", reviewer: null },
    cost: { rows_read: 0, rows_written: 0, note: "rows counted from the snapshot this run read" },
    register_hash: entry?.sha256 ?? null,
  };

  if (!taxonomy || !activity) {
    trace.step("load snapshots", "readFile", "taxonomy + activity", "one or both snapshots are missing");
    return { ...base, finished_at: new Date().toISOString(), steps: trace.steps };
  }

  const caseRow = activity.variance_cases.find((row) => row.var_id === varId) ?? activity.variance_cases[0];
  const inventoryRow = taxonomy.variances.find((row) => row.var_id === caseRow?.var_id);
  if (!caseRow || !inventoryRow) {
    trace.step("read the variance case", "GET /api/taxonomy/variance-cases", varId || "(first case)", "no case or no inventory row");
    return { ...base, finished_at: new Date().toISOString(), steps: trace.steps };
  }

  trace.step(
    "read the inventory row",
    "GET /api/taxonomy/variances",
    inventoryRow.var_id,
    `${inventoryRow.pattern_name}; compares ${inventoryRow.compared_actual_vs}; measures ${inventoryRow.measures}; decomposition method ${inventoryRow.decomposition_method}`,
  );
  trace.step(
    "read the case",
    "GET /api/taxonomy/variance-cases",
    caseRow.var_id,
    `${caseRow.analysis} for ${caseRow.period}: actual ${money(caseRow.actual)}, prior quarter ${money(caseRow.prior_quarter)}, plan ${money(caseRow.plan)}`,
  );

  const movement = caseRow.actual - caseRow.prior_quarter;
  trace.step(
    "measure the movement",
    "in-process",
    `${caseRow.var_id} ${caseRow.period}`,
    `against prior quarter ${money(movement)} (${caseRow.prior_quarter === 0 ? "no prior value" : `${((movement / caseRow.prior_quarter) * 100).toFixed(1)}%`}), against plan ${money(caseRow.actual - caseRow.plan)}`,
  );

  const drivers = caseRow.drivers ?? [];
  trace.step(
    "look for the driver amounts",
    "in-process",
    `${drivers.length} drivers named`,
    drivers.length === 0
      ? "the case names no drivers, so there is nothing to decompose"
      : `the case names ${drivers.join(", ")}, and carries no amount against any of them`,
  );

  const refusal = drivers.length === 0
    ? "escalate: the case names no drivers, so no decomposition can be stated"
    : `escalate: driver amounts are missing for ${drivers.join(", ")}, so any decomposition would be invented`;

  return {
    ...base,
    finished_at: new Date().toISOString(),
    verdict: refusal,
    steps: trace.steps,
    findings: {
      var_id: caseRow.var_id,
      period: caseRow.period,
      movement_vs_prior_quarter: movement,
      movement_vs_plan: caseRow.actual - caseRow.plan,
      drivers_named: drivers.length,
      drivers_with_amount: 0,
      missing_field: "driver amount",
    },
    cites: [
      { label: `inventory row ${inventoryRow.var_id}`, from: "apps/volt-console/server/knowledge/taxonomy/recon_variance.json" },
      { label: `case ${caseRow.var_id} as of ${activity.as_of} (synthetic, seed ${activity.seed})`, from: "apps/volt-console/server/knowledge/taxonomy/process_activity.json" },
      { label: `method ${entry?.file ?? "agents/variance-agent.md"}`, from: entry?.file ?? "agents/variance-agent.md" },
    ],
    cost: { rows_read: 2, rows_written: 0, note: "rows counted from the snapshot this run read" },
  };
}

/** The journal entry agent: it takes an item that needs an entry, and refuses one it cannot derive. */
function runJournalEntry(breakId: string, requestedBy: string, requestedBySource: string): AgentRun {
  const trace = new Trace();
  const startedAt = new Date().toISOString();
  const activity = activitySnapshot();
  const agent = "agent:journal-entry";
  const entry = registerEntry(agent);
  const scope = scopeFor(agent);

  const base: AgentRun = {
    id: `RUN-${startedAt.replace(/[-:.TZ]/g, "").slice(0, 14)}-${(runs.length + 1).toString().padStart(3, "0")}`,
    agent,
    agent_label: scope.label,
    requested_by: requestedBy,
    requested_by_source: requestedBySource,
    started_at: startedAt,
    finished_at: startedAt,
    status: "refused",
    verdict: "escalate: no entry can be derived",
    steps: trace.steps,
    findings: {},
    cites: [],
    proposal: null,
    approvals: { attempted: false, note: "This agent may propose an entry. It does not post." },
    human_review: { required: true, state: "pending", reviewer: null },
    cost: { rows_read: 0, rows_written: 0, note: "rows counted from the snapshot this run read" },
    register_hash: entry?.sha256 ?? null,
  };

  if (!activity) {
    trace.step("load the activity snapshot", "readFile", "activity", "the snapshot is missing");
    return { ...base, finished_at: new Date().toISOString(), steps: trace.steps };
  }

  const candidates = activity.breaks.filter((brk) => brk.classification === "adjustment required");
  const row = (breakId ? activity.breaks.find((brk) => brk.break_id === breakId) : undefined) ?? candidates[0];
  if (!row) {
    trace.step("find an item that needs an entry", "GET /api/taxonomy/activity", breakId || "(largest adjustment)", "no break is classified adjustment required");
    return { ...base, finished_at: new Date().toISOString(), steps: trace.steps, verdict: "escalate: nothing in the period needs an entry" };
  }

  trace.step(
    "read the item",
    "GET /api/taxonomy/activity",
    row.break_id,
    `${row.rec_id}, ${row.classification}, ${money(row.difference)} between ${row.side_a} and ${row.side_b}, root cause ${row.root_cause || "not named"}`,
  );
  const accountPair = /^[A-Z0-9]{4,}-\d{4,}$/.test(row.line_key) ? row.line_key : "";
  trace.step(
    "look for the debit and credit account",
    "in-process",
    row.break_id,
    accountPair
      ? `the line key gives the account pair ${accountPair}`
      : `the break carries a line key "${row.line_key}" that is not an account pair, so the accounts would have to come from the event's rule, which this snapshot does not carry`,
  );

  const refusal = accountPair
    ? `propose: an entry on ${accountPair} for ${money(row.difference)}`
    : `escalate: no debit and credit account on ${row.break_id}; the pair has to come from the event rule, and inventing one would post to the wrong account`;

  return {
    ...base,
    finished_at: new Date().toISOString(),
    verdict: refusal,
    steps: trace.steps,
    findings: {
      break_id: row.break_id,
      rec_id: row.rec_id,
      amount: row.difference,
      classification: row.classification,
      root_cause: row.root_cause || null,
      account_pair: accountPair || null,
      missing_field: accountPair ? null : "debit and credit account",
    },
    cites: [
      { label: `break ${row.break_id} as of ${activity.as_of} (synthetic, seed ${activity.seed})`, from: "apps/volt-console/server/knowledge/taxonomy/process_activity.json" },
      { label: `method ${entry?.file ?? "agents/journal-entry-agent.md"}`, from: entry?.file ?? "agents/journal-entry-agent.md" },
    ],
    cost: { rows_read: candidates.length + 1, rows_written: 0, note: "rows counted from the snapshot this run read" },
  };
}

const RUNNERS: Record<string, (selector: string, by: string, source: string) => AgentRun> = {
  "agent:recon": runRecon,
  "agent:variance": runVariance,
  "agent:journal-entry": runJournalEntry,
};

export function runAgent(agentId: string, selector: string, requestedBy: string, requestedBySource = "claimed"): AgentRun {
  const id = agentId.startsWith("agent:") ? agentId : `agent:${agentId.replace(/-agent$/, "")}`;
  const runner = RUNNERS[id];
  if (!runner) {
    throw Object.assign(new Error(`no runnable agent ${agentId}`), { status: 404, known: Object.keys(RUNNERS) });
  }
  if (!agentRegister()) {
    throw Object.assign(new Error("the agent register has not been built, so a run cannot be attributed"), { status: 503 });
  }
  const run = runner(selector, requestedBy, requestedBySource);
  append(run);
  record({
    actor: requestedBy,
    role: "requester",
    action: "agent-run",
    object: `${run.id} ${run.agent}`,
    detail: `${run.status}: ${run.verdict}`,
  });
  return run;
}

export const agentRuns = (): AgentRun[] => runs;
export const resetAgentRuns = (): void => {
  runs.length = 0;
};

export const agentRunsRouter = () => {
  const router = express.Router();

  router.get("/runs", (_req, res) => {
    const register = agentRegister();
    res.json({
      storage: runsFile ? "memory and a JSONL file" : "memory only, for the life of this process",
      traced_since: runs.length > 0 ? runs[runs.length - 1].started_at : null,
      keep: KEEP,
      total: runs.length,
      register_loaded: Boolean(register),
      runs,
    });
  });

  router.post("/:id/run", (req, res) => {
    const body = (req.body ?? {}) as { rec_id?: string; var_id?: string; break_id?: string; actor?: string };
    const requestedBy = String(body.actor ?? res.locals.actor ?? "").trim();
    if (!requestedBy) {
      res.status(401).json({ error: "A run needs a requester", detail: "Send { actor } or sign in." });
      return;
    }
    const selector = String(body.rec_id ?? body.var_id ?? body.break_id ?? "");
    try {
      const run = runAgent(String(req.params.id), selector, requestedBy, String(res.locals.actorSource ?? "claimed"));
      res.json({ ok: run.status === "completed", run });
    } catch (failure) {
      const error = failure as Error & { status?: number; known?: string[] };
      res.status(error.status ?? 500).json({ error: error.message, known: error.known });
    }
  });

  return router;
};
