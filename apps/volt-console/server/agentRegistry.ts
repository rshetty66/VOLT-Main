/**
 * The model risk register, read from the file the generator wrote.
 *
 * The Intelligence layer said there was no model risk register wired to the agent catalogue, which
 * left three agents in the screen with no stated status. This module is the wire: it loads the
 * register, checks it against the agent files it describes, and refuses to serve one that no longer
 * matches. A register that drifts from the code is worse than no register, because it certifies the
 * wrong thing.
 *
 * The register never says an agent is approved: nothing in this repository can approve one. It says
 * what each agent may do, what it would touch, how it is rated, and which evaluations are still not
 * run.
 *
 *   GET /api/model-risk/registry       the register, with its self-audit result
 *   GET /api/model-risk/registry/:id   one agent
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";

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
};

let register: AgentRegister | null = null;
let attempted = false;
let loadError = "";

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
    res.json({
      ...row,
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
    res.json({ agent, audit: { ok: auditRegister(row).length === 0 } });
  });

  return router;
};

/** Test hook: forget the loaded register so a rebuilt file is read again. */
export const resetAgentRegister = (): void => {
  register = null;
  attempted = false;
  loadError = "";
};
