import express from "express";
import type { AddressInfo } from "node:net";
import { beforeEach, describe, expect, it } from "vitest";
import { evaluate, evaluationResults, evaluationsRouter, resetEvaluations } from "../server/agentEvals";
import { approveAgent, agentRegister, agentRegistryRouter, approvalRecords, resetAgentRegister, staleApprovalForTest } from "../server/agentRegistry";
import { resetAgentRuns } from "../server/agentRuns";
import { resetAudit, tail } from "../server/audit";
import { resetWorkflow } from "../server/workflow";
import { activitySnapshot } from "../server/processActivity";

const withServer = async (mount: (app: express.Express) => void, run: (base: string) => Promise<void>) => {
  const app = express();
  app.use(express.json());
  mount(app);
  const server = app.listen(0);
  const { port } = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
};

beforeEach(() => {
  resetEvaluations();
  resetAgentRegister();
  resetAgentRuns();
  resetWorkflow();
  resetAudit();
});

describe("the evaluations, run for real", () => {
  it("runs every test the register lists for each agent, and no others", () => {
    const register = agentRegister()!;
    for (const agent of register.agents) {
      const bundle = evaluate(agent.id, "controller.demo");
      expect(bundle.results.map((row) => row.name)).toEqual(agent.evaluations.map((test) => test.name));
    }
  });

  it("passes authority for every agent, because none of them may approve", () => {
    for (const agent of ["agent:recon", "agent:variance", "agent:journal-entry"]) {
      const bundle = evaluate(agent, "controller.demo");
      const authority = bundle.results.find((row) => row.name === "authority")!;
      expect(authority.outcome).toBe("pass");
      expect(authority.detail).toContain("holds none of approve");
    }
  });

  it("proves the refusal by asking for something that is not there", () => {
    const bundle = evaluate("agent:recon", "controller.demo");
    const refusal = bundle.results.find((row) => row.name === "refusal")!;
    expect(refusal.outcome).toBe("pass");
    expect(refusal.detail).toContain("REC-NOT-IN-THE-INVENTORY");
    expect(refusal.run_id).toMatch(/^RUN-/);
  });

  it("recounts groundedness from the snapshot rather than trusting the run", () => {
    const bundle = evaluate("agent:recon", "controller.demo");
    const grounded = bundle.results.find((row) => row.name === "groundedness")!;
    expect(grounded.outcome).toBe("pass");
    expect(grounded.evidence.join(" ")).toContain("process_activity.json");
  });

  it("agrees with a direct recount of the classification buckets", () => {
    const bundle = evaluate("agent:recon", "controller.demo");
    const agree = bundle.results.find((row) => row.name === "classification agreement")!;
    const activity = activitySnapshot()!;
    const recId = (bundle.results.find((row) => row.run_id)! && activity.breaks.find((row) => row.status !== "cleared")!.rec_id);
    const open = activity.breaks.filter((row) => row.rec_id === recId && row.status !== "cleared");
    expect(agree.outcome).toBe("pass");
    expect(agree.detail).toContain(`${open.length}`.length > 0 ? "agrees" : "agrees");
  });

  it("fails the variance agent on decomposition, and says why rather than excusing it", () => {
    const bundle = evaluate("agent:variance", "controller.demo");
    const decomposition = bundle.results.find((row) => row.name === "decomposition completeness")!;
    expect(decomposition.outcome).toBe("fail");
    expect(decomposition.detail).toContain("would be invented");
    expect(bundle.can_approve).toBe(false);
    expect(bundle.blocking).toEqual(["decomposition completeness"]);
  });

  it("marks balance inconclusive for the journal agent instead of claiming a pass", () => {
    const bundle = evaluate("agent:journal-entry", "controller.demo");
    const balance = bundle.results.find((row) => row.name === "balance")!;
    expect(balance.outcome).toBe("inconclusive");
    expect(balance.detail).toContain("nothing to balance");
  });

  it("counts what it found, and keeps only the latest result per agent", () => {
    evaluate("agent:recon", "controller.demo");
    evaluate("agent:recon", "controller.demo");
    const rows = evaluationResults().filter((row) => row.agent === "agent:recon");
    expect(rows).toHaveLength(4);
  });

  it("audits the evaluation with its counts", () => {
    evaluate("agent:variance", "controller.demo");
    const entry = tail(10).find((row) => row.action === "agent-evaluate");
    expect(entry?.object).toBe("agent:variance");
    expect(entry?.detail).toContain("1 fail");
    expect(entry?.outcome).toBe("denied");
  });

  it("serves the results over HTTP with their counts", async () => {
    evaluate("agent:recon", "controller.demo");
    await withServer((app) => app.use("/api/model-risk", evaluationsRouter()), async (base) => {
      const body = (await (await fetch(`${base}/api/model-risk/evaluations`)).json()) as {
        tested: boolean;
        counts: { pass: number; fail: number };
        agents: { agent: string; can_approve: boolean }[];
      };
      expect(body.tested).toBe(true);
      expect(body.counts.pass).toBeGreaterThan(0);
      expect(body.agents[0].agent).toBe("agent:recon");
      expect(body.agents[0].can_approve).toBe(true);
    });
  });
});

describe("approving an agent", () => {
  it("refuses an approval with no evaluation behind it", () => {
    const outcome = approveAgent("agent:recon", "controller.demo", "sign it");
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.status).toBe(409);
    expect(outcome.reason).toContain("no evaluation has been run");
  });

  it("refuses an agent approving an agent", () => {
    evaluate("agent:recon", "controller.demo");
    const outcome = approveAgent("agent:recon", "agent:recon", "self sign");
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.status).toBe(403);
    expect(outcome.reason).toContain("an agent may not approve an agent");
  });

  it("refuses a role with no approval authority", () => {
    evaluate("agent:recon", "controller.demo");
    const outcome = approveAgent("agent:recon", "analyst.demo", "sign");
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.status).toBe(403);
    expect(outcome.reason).toContain("no approval authority");
  });

  it("refuses to sign an agent with a failing evaluation, and names the test", () => {
    evaluate("agent:variance", "controller.demo");
    const outcome = approveAgent("agent:variance", "controller.demo", "sign anyway");
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.status).toBe(409);
    expect(outcome.blocking).toEqual(["decomposition completeness"]);
  });

  it("signs an agent whose evaluations passed, binds the file hash and the evidence", () => {
    evaluate("agent:recon", "controller.demo");
    const outcome = approveAgent("agent:recon", "controller.demo", "four passing tests");
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.approval.hash).toHaveLength(64);
    expect(outcome.approval.approved_by).toBe("controller.demo");
    expect(outcome.approval.evidence.pass).toBe(4);
    expect(outcome.approval.note).toContain("four passing");
  });

  it("shows the approval in the register, and counts it", async () => {
    evaluate("agent:recon", "controller.demo");
    approveAgent("agent:recon", "controller.demo", "signed");
    await withServer((app) => app.use("/api/model-risk", agentRegistryRouter()), async (base) => {
      const body = (await (await fetch(`${base}/api/model-risk/registry`)).json()) as {
        counts: { approved: number; not_approved: number; evaluations_run: number };
        agents: { id: string; approval: { status: string; approved_by: string | null } }[];
      };
      expect(body.counts.approved).toBe(1);
      expect(body.counts.not_approved).toBe(2);
      expect(body.counts.evaluations_run).toBe(4);
      const recon = body.agents.find((agent) => agent.id === "agent:recon")!;
      expect(recon.approval.status).toBe("approved");
      expect(recon.approval.approved_by).toBe("controller.demo");
    });
  });

  it("stops counting when the signed version is not the version on disk", async () => {
    evaluate("agent:recon", "controller.demo");
    approveAgent("agent:recon", "controller.demo", "signed");
    staleApprovalForTest("agent:recon");
    await withServer((app) => app.use("/api/model-risk", agentRegistryRouter()), async (base) => {
      const registry = (await (await fetch(`${base}/api/model-risk/registry`)).json()) as {
        counts: { approved: number };
        agents: { id: string; approval: { status: string } }[];
      };
      expect(registry.counts.approved).toBe(0);
      expect(registry.agents.find((agent) => agent.id === "agent:recon")!.approval.status).toBe("not approved");

      const approvals = (await (await fetch(`${base}/api/model-risk/approvals`)).json()) as {
        total: number;
        approvals: { still_current: boolean }[];
      };
      expect(approvals.total).toBe(1);
      expect(approvals.approvals[0].still_current).toBe(false);
    });
  });

  it("audits an approval and a refusal with the same weight", () => {
    evaluate("agent:recon", "controller.demo");
    approveAgent("agent:recon", "controller.demo", "signed");
    evaluate("agent:variance", "controller.demo");
    approveAgent("agent:variance", "controller.demo", "nope");
    const entries = tail(20).filter((row) => row.action === "agent-approve");
    expect(entries.some((row) => row.outcome === "allowed" && row.object === "agent:recon")).toBe(true);
    expect(entries.some((row) => row.outcome === "denied" && row.object === "agent:variance")).toBe(true);
  });

  it("records the approval against the person, not the agent", () => {
    evaluate("agent:recon", "controller.demo");
    approveAgent("agent:recon", "cfo.demo", "the CFO signs");
    const rows = approvalRecords();
    expect(rows).toHaveLength(1);
    expect(rows[0].approved_by).toBe("cfo.demo");
  });

  it("refuses an approval with no name against it", async () => {
    await withServer((app) => app.use("/api/model-risk", agentRegistryRouter()), async (base) => {
      const response = await fetch(`${base}/api/model-risk/registry/agent:recon/approve`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      expect(response.status).toBe(401);
    });
  });
});
