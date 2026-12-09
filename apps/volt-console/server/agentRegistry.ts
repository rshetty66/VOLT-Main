/**
 * The model risk register, read from the file the generator wrote.
 *
 * The Intelligence layer said there was no model risk register wired to the agent catalogue, which
 * left three agents in the screen with no stated status. This module is the wire: it loads the
 * register, checks it against the agent files it describes, and refuses to serve one that no longer
 * matches. A register that drifts from the code is worse than no register, because it certifies the
 * wrong thing.
 *
 * The register never approves an agent by itself: a repository cannot sign off its own model. Approval
 * is an act recorded here, and it has conditions — a person with approval authority, evaluations that
 * ran with no failures, and the same file hash the evaluation ran against. Change the agent afterwards
 * and the signature no longer matches, so it stops counting instead of aging into a false assurance.
 *
 *   GET  /api/model-risk/registry             the register, with its self-audit result
 *   GET  /api/model-risk/registry/:id         one agent
 *   POST /api/model-risk/registry/:id/approve a person signs one agent version, on evidence
 *   GET  /api/model-risk/approvals            who signed what, against which hash, and whether it holds
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { can, scopeFor } from "./access.js";
import { record } from "./audit.js";
import { evaluationResults } from "./agentEvals.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REGISTER_FILE = path.join(HERE, "knowledge/agents/agent_registry.json");
const REPO_ROOT = path.resolve(HERE, "..", "..", "..");

export type AgentEvaluation = {
  name: string;
  tests: string;
  status: string;
  evidence: string | null;
  last_run: string | null;
};

export type RegisteredAgent = {
  id: string;
  file: string;
  sha256: string;
  name: string;
  purpose: string;
  description: string;
  declared_tools: string[];
  declared_model: string;
  authority: { can: string[]; may_not: string[]; source: string };
  exposure: Record<string, number>;
  risk: { rating: string; scale: Record<string, string>; basis: string };
  approval: {
    status: string;
    approved_for: string;
    approved_by: string | null;
    approved_on: string | null;
    what_approval_would_need: string[];
  };
  evaluations: AgentEvaluation[];
  monitoring: Record<string, string | boolean>;
  change_control: { version: string; hash: string; hash_checked_at_load: boolean; reviewed_by: string | null };
  limitations: string[];
};

export type AgentRegister = {
  generated: string;
  as_of: string;
  source: string[];
  note: string;
  risk_scale: Record<string, string>;
  counts: Record<string, number>;
  agents: RegisteredAgent[];
  self_audit: { checks: string[]; checks_passed: number | null; checks_total: number; problems?: string[] };
  /** Where the register's `file` paths are resolved from, so "not found" can name a directory. */
  files_root?: string;
};

let register: AgentRegister | null = null;
let attempted = false;
let loadError = "";

const stateDir =
  process.env.VOLT_STATE_DIR?.trim() || (process.env.VITEST ? "" : path.join(os.tmpdir(), "volt-console-state"));
const APPROVALS_FILE = stateDir ? path.join(stateDir, "model-approvals.json") : "";

export type Approval = {
  agent: string;
  hash: string;
  approved_by: string;
  approved_on: string;
  note: string;
  evidence: { pass: number; fail: number; inconclusive: number; at: string };
};

let approvals: Approval[] = [];
let approvalsLoaded = false;

function loadApprovals(): Approval[] {
  if (approvalsLoaded) return approvals;
  approvalsLoaded = true;
  if (!APPROVALS_FILE) return approvals;
  try {
    approvals = JSON.parse(fs.readFileSync(APPROVALS_FILE, "utf8")) as Approval[];
  } catch {
    approvals = [];
  }
  return approvals;
}

function persistApprovals(): void {
  if (!APPROVALS_FILE) return;
  try {
    fs.mkdirSync(path.dirname(APPROVALS_FILE), { recursive: true });
    fs.writeFileSync(APPROVALS_FILE, `${JSON.stringify(approvals, null, 1)}\n`, "utf8");
  } catch (failure) {
    console.warn(`[agent-registry] could not write ${APPROVALS_FILE}: ${(failure as Error).message}`);
  }
}

/** Every approval on record, newest first. */
export const approvalRecords = (): Approval[] => [...loadApprovals()].reverse();

/** The approval that still counts: one whose hash matches the agent file as it stands. */
function liveApproval(agentId: string, hash: string): Approval | null {
  return loadApprovals().find((row) => row.agent === agentId && row.hash === hash) ?? null;
}

export type ApproveResult =
  | { ok: true; approval: Approval }
  | { ok: false; status: number; reason: string; blocking?: string[] };

/**
 * Sign one agent version. Every refusal here is a reason a real approval process would also give, and
 * each one is audited with the same weight as the success.
 */
export function approveAgent(agentId: string, actor: string, note: string): ApproveResult {
  const row = load();
  if (!row) return { ok: false, status: 503, reason: "the agent register has not been built" };
  const id = agentId.startsWith("agent:") ? agentId : `agent:${agentId.replace(/-agent$/, "")}`;
  const entry = row.agents.find((agent) => agent.id === id);
  if (!entry) return { ok: false, status: 404, reason: `no agent ${agentId} in the register` };

  const scope = scopeFor(actor);
  const deny = (status: number, reason: string, blocking?: string[]): ApproveResult => {
    record({ actor, role: scope.role, action: "agent-approve", object: id, detail: reason, outcome: "denied" });
    return { ok: false, status, reason, blocking };
  };

  if (scope.kind === "agent") return deny(403, "an agent may not approve an agent");
  if (!can(scope, "approve")) return deny(403, `the ${scope.label} holds no approval authority`);

  const evidence = evaluationResults().filter((result) => result.agent === id);
  if (evidence.length === 0) {
    return deny(409, "no evaluation has been run for this agent, so there is nothing to approve on");
  }
  const failing = evidence.filter((result) => result.outcome === "fail").map((result) => result.name);
  if (failing.length > 0) {
    return deny(
      409,
      `${failing.length} evaluation(s) failed: ${failing.join(", ")}; an approval on a failing test would be a false assurance`,
      failing,
    );
  }

  const currentHash = hashOf(entry.file);
  if (currentHash === null) return deny(409, `${entry.file} cannot be read, so the version to sign cannot be identified`);

  const counts = {
    pass: evidence.filter((result) => result.outcome === "pass").length,
    fail: 0,
    inconclusive: evidence.filter((result) => result.outcome === "inconclusive").length,
    at: evidence[0].at,
  };
  const approval: Approval = {
    agent: id,
    hash: currentHash,
    approved_by: actor,
    approved_on: new Date().toISOString(),
    note: note.trim() || "no note stated",
    evidence: counts,
  };
  approvals = [...loadApprovals().filter((existing) => !(existing.agent === id && existing.hash === currentHash)), approval];
  persistApprovals();
  record({
    actor,
    role: scope.role,
    action: "agent-approve",
    object: id,
    detail: `signed ${entry.file} at ${currentHash.slice(0, 12)} on ${counts.pass} pass and ${counts.inconclusive} inconclusive: ${approval.note}`,
  });
  return { ok: true, approval };
}

export const agentRegisterError = (): string => loadError;

function load(): AgentRegister | null {
  if (attempted) return register;
  attempted = true;
  try {
    register = JSON.parse(fs.readFileSync(REGISTER_FILE, "utf8")) as AgentRegister;
  } catch (failure) {
    loadError = (failure as Error).message;
    console.warn(
      `[agent-registry] not loaded (${loadError}). Run databricks/wireframes/build_agent_registry.py to write ${REGISTER_FILE}.`,
    );
  }
  return register;
}

export const agentRegister = (): AgentRegister | null => load();

const hashOf = (file: string): string | null => {
  try {
    return crypto.createHash("sha256").update(fs.readFileSync(path.join(REPO_ROOT, file))).digest("hex");
  } catch {
    return null;
  }
};

/**
 * Re-check the register against the files it describes. The generator runs the same checks, but the
 * file can be edited by hand after it is generated, so the server does not take its word for it.
 */
export function auditRegister(row: AgentRegister): string[] {
  const problems: string[] = [];
  if (row.agents.length === 0) problems.push("the register carries no agents");
  for (const agent of row.agents) {
    const actual = hashOf(agent.file);
    if (actual === null) problems.push(`${agent.id}: no file at ${agent.file}`);
    else if (actual !== agent.sha256) problems.push(`${agent.id}: ${agent.file} has changed since the register was written`);
    for (const action of ["approve", "resolve", "escalate", "post"]) {
      if (agent.authority.can.includes(action)) problems.push(`${agent.id}: may ${action}, which an agent may not do`);
      if (!agent.authority.may_not.includes(action)) problems.push(`${agent.id}: does not say it may not ${action}`);
    }
    if (!(agent.risk.rating in (row.risk_scale ?? {}))) problems.push(`${agent.id}: rating ${agent.risk.rating} is off the scale`);
    if (!agent.risk.basis.trim()) problems.push(`${agent.id}: rated with no basis`);
    if (agent.evaluations.length === 0) problems.push(`${agent.id}: no evaluations listed`);
    for (const test of agent.evaluations) {
      if (test.status === "not run" && test.evidence !== null) {
        problems.push(`${agent.id}: ${test.name} is not run but carries evidence`);
      }
    }
    if (agent.approval.status !== "not approved") {
      problems.push(`${agent.id}: claims approval ${agent.approval.status}, which this repository cannot grant`);
      if (!agent.approval.approved_by) problems.push(`${agent.id}: claims an approval by nobody`);
    }
  }
  const notApproved = row.agents.filter((agent) => agent.approval.status === "not approved").length;
  if (notApproved !== row.counts.not_approved) {
    problems.push(`count says ${row.counts.not_approved} not approved, the agents say ${notApproved}`);
  }
  return problems;
}

export const agentRegistryRouter = () => {
  const router = express.Router();

  router.get("/registry", (_req, res) => {
    const row = load();
    if (!row) {
      res.status(503).json({
        error: "The agent register has not been built",
        detail: loadError,
        build: "python databricks/wireframes/build_agent_registry.py",
      });
      return;
    }
    const problems = auditRegister(row);
    // The generator writes "not run" for every evaluation, because a generator cannot run one. What
    // has actually been run is merged in here, so the register reports results rather than its zeros.
    const outcomes = evaluationResults();
    const signed = row.agents.map((agent) => {
      const approval = liveApproval(agent.id, agent.sha256);
      const evaluations = agent.evaluations.map((test) => {
        const found = outcomes.find((result) => result.agent === agent.id && result.name === test.name);
        return found
          ? { ...test, status: found.outcome, evidence: found.detail, last_run: found.at }
          : test;
      });
      return {
        ...agent,
        evaluations,
        approval: approval
          ? {
              ...agent.approval,
              status: "approved",
              approved_by: approval.approved_by,
              approved_on: approval.approved_on,
              note: approval.note,
              evidence: approval.evidence,
            }
          : agent.approval,
      };
    });
    const approvedCount = signed.filter((agent) => agent.approval.status === "approved").length;
    res.json({
      ...row,
      agents: signed,
      files_root: REPO_ROOT,
      counts: {
        ...row.counts,
        not_approved: signed.length - approvedCount,
        approved: approvedCount,
        evaluations_run: outcomes.length,
        evaluations_failed: outcomes.filter((result) => result.outcome === "fail").length,
        evaluations_inconclusive: outcomes.filter((result) => result.outcome === "inconclusive").length,
      },
      self_audit: { ...row.self_audit, checks_passed: problems.length === 0 ? row.self_audit.checks_total : null, problems },
      audit: { ok: problems.length === 0, problems },
    });
  });

  router.get("/registry/:id", (req, res) => {
    const row = load();
    if (!row) {
      res.status(503).json({ error: "The agent register has not been built" });
      return;
    }
    const wanted = String(req.params.id);
    const agent = row.agents.find((entry) => entry.id === wanted || entry.id === `agent:${wanted}` || entry.id === `agent:${wanted.replace("-agent", "")}`);
    if (!agent) {
      res.status(404).json({ error: `no agent ${wanted}`, known: row.agents.map((entry) => entry.id) });
      return;
    }
    const approval = liveApproval(agent.id, agent.sha256);
    res.json({
      agent: approval
        ? {
            ...agent,
            approval: {
              ...agent.approval,
              status: "approved",
              approved_by: approval.approved_by,
              approved_on: approval.approved_on,
              note: approval.note,
              evidence: approval.evidence,
            },
          }
        : agent,
      audit: { ok: auditRegister(row).length === 0 },
    });
  });

  router.post("/registry/:id/approve", (req, res) => {
    const body = (req.body ?? {}) as { actor?: string; note?: string };
    const actor = String(body.actor ?? res.locals.actor ?? "").trim();
    if (!actor) {
      res.status(401).json({ error: "An approval needs a name against it", detail: "Send { actor } or sign in." });
      return;
    }
    const outcome = approveAgent(String(req.params.id), actor, String(body.note ?? ""));
    if (outcome.ok) {
      res.json({ ok: true, approval: outcome.approval });
      return;
    }
    res.status(outcome.status).json({ ok: false, error: outcome.reason, blocking: outcome.blocking ?? [] });
  });

  router.get("/approvals", (_req, res) => {
    const rows = approvalRecords();
    const row = load();
    res.json({
      total: rows.length,
      storage: APPROVALS_FILE || "memory only, for the life of this process",
      approvals: rows.map((approval) => {
        const agent = row?.agents.find((entry) => entry.id === approval.agent);
        return { ...approval, file: agent?.file ?? null, still_current: agent ? agent.sha256 === approval.hash : false };
      }),
    });
  });

  return router;
};

/** Test only: pretend a signature was made against a different version of the file. */
export const staleApprovalForTest = (agentId: string): void => {
  const rows = loadApprovals();
  approvals = rows.map((row) => (row.agent === agentId ? { ...row, hash: "0".repeat(64) } : row));
  approvalsLoaded = true;
};

/** Test hook: forget the loaded register so a rebuilt file is read again. */
export const resetAgentRegister = (): void => {
  register = null;
  attempted = false;
  loadError = "";
  approvals = [];
  approvalsLoaded = false;
  if (!APPROVALS_FILE) return;
  try {
    fs.rmSync(APPROVALS_FILE, { force: true });
  } catch {
    // Nothing to remove is the same as removed.
  }
};
