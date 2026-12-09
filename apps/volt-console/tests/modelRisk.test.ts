import express from "express";
import fs from "node:fs";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { beforeEach, describe, expect, it } from "vitest";
import { agentRegister, agentRegistryRouter, auditRegister, resetAgentRegister } from "../server/agentRegistry";
import { agentRuns, agentRunsRouter, resetAgentRuns, runAgent } from "../server/agentRuns";
import { resetAudit, tail } from "../server/audit";
import { resetWorkflow, workflowQueue } from "../server/workflow";
import { activitySnapshot } from "../server/processActivity";

const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");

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
  resetAgentRegister();
  resetAgentRuns();
  resetWorkflow();
  resetAudit();
});

describe("the model risk register", () => {
  it("loads a register for every agent the console offers", () => {
    const register = agentRegister();
    expect(register).not.toBeNull();
    expect(register!.agents.map((agent) => agent.id)).toEqual(["agent:recon", "agent:variance", "agent:journal-entry"]);
  });

  it("passes its own audit against the files it describes", () => {
    const register = agentRegister()!;
    expect(auditRegister(register)).toEqual([]);
    expect(register.self_audit.checks_passed).toBe(register.self_audit.checks_total);
  });

  it("carries the hash of each agent file, and the hash matches the file", async () => {
    const crypto = await import("node:crypto");
    for (const agent of agentRegister()!.agents) {
      const text = fs.readFileSync(path.join(REPO_ROOT, agent.file));
      expect(crypto.createHash("sha256").update(text).digest("hex")).toBe(agent.sha256);
    }
  });

  it("takes each agent's authority from the access configuration, not from prose", () => {
    for (const agent of agentRegister()!.agents) {
      expect(agent.authority.can.length).toBeGreaterThan(0);
      expect(agent.authority.can).not.toContain("approve");
      expect(agent.authority.may_not).toContain("approve");
      expect(agent.authority.source).toContain("roles.json");
    }
  });

  it("approves none of them, and says what an approval would need", () => {
    const register = agentRegister()!;
    expect(register.counts.not_approved).toBe(register.agents.length);
    for (const agent of register.agents) {
      expect(agent.approval.status).toBe("not approved");
      expect(agent.approval.approved_by).toBeNull();
      expect(agent.approval.what_approval_would_need.length).toBeGreaterThanOrEqual(3);
    }
  });

  it("lists the evaluations a register expects, and claims none has run", () => {
    const register = agentRegister()!;
    const expected = register.agents.flatMap((agent) => agent.evaluations);
    expect(expected.length).toBeGreaterThanOrEqual(9);
    for (const test of expected) {
      expect(test.status).toBe("not run");
      expect(test.evidence).toBeNull();
    }
    expect(register.counts.evaluations_run).toBe(0);
  });

  it("rates every agent from the scale, with the reason it was rated that way", () => {
    const register = agentRegister()!;
    for (const agent of register.agents) {
      expect(Object.keys(register.risk_scale)).toContain(agent.risk.rating);
      expect(agent.risk.basis.length).toBeGreaterThan(30);
    }
    expect(register.counts.high).toBe(2);
  });

  it("counts the inventory each agent would touch from the taxonomy, not from a claim", async () => {
    const taxonomy = JSON.parse(
      fs.readFileSync(path.join(__dirname, "..", "server", "knowledge", "taxonomy", "recon_variance.json"), "utf8"),
    ) as { counts: { reconciliations: number; variances: number } };
    const recon = agentRegister()!.agents.find((agent) => agent.id === "agent:recon")!;
    expect(recon.exposure.reconciliations).toBe(taxonomy.counts.reconciliations);
    expect(recon.exposure.variances).toBe(taxonomy.counts.variances);
  });

  it("refuses a register that has drifted from its agent file", () => {
    const register = structuredClone(agentRegister()!);
    register.agents[0].sha256 = "0".repeat(64);
    const problems = auditRegister(register);
    expect(problems.some((problem) => problem.includes("has changed since the register was written"))).toBe(true);
  });

  it("refuses a register that grants an agent approval", () => {
    const register = structuredClone(agentRegister()!);
    register.agents[0].authority.can = [...register.agents[0].authority.can, "approve"];
    expect(auditRegister(register).some((problem) => problem.includes("may approve"))).toBe(true);
  });

  it("refuses a register that claims an approval it cannot substantiate", () => {
    const register = structuredClone(agentRegister()!);
    register.agents[0].approval.status = "approved";
    expect(auditRegister(register).some((problem) => problem.includes("claims approval approved"))).toBe(true);
  });

  it("serves the register over HTTP with its audit result", async () => {
    await withServer((app) => app.use("/api/model-risk", agentRegistryRouter()), async (base) => {
      const body = (await (await fetch(`${base}/api/model-risk/registry`)).json()) as {
        agents: unknown[];
        audit: { ok: boolean; problems: string[] };
      };
      expect(body.agents).toHaveLength(3);
      expect(body.audit.ok).toBe(true);
    });
  });

  it("serves one agent, and 404s an agent it does not know", async () => {
    await withServer((app) => app.use("/api/model-risk", agentRegistryRouter()), async (base) => {
      const one = (await (await fetch(`${base}/api/model-risk/registry/recon-agent`)).json()) as { agent: { id: string } };
      expect(one.agent.id).toBe("agent:recon");
      const missing = await fetch(`${base}/api/model-risk/registry/agent:nothing`);
      expect(missing.status).toBe(404);
    });
  });
});

describe("tracing an agent run", () => {
  it("runs the reconciliation agent on real breaks and records each step", () => {
    const run = runAgent("agent:recon", "", "group.controller");
    expect(run.status).toBe("completed");
    expect(run.steps.length).toBeGreaterThanOrEqual(5);
    expect(run.steps[0].step).toBe("read the inventory row");
    for (const step of run.steps) {
      expect(step.tool.length).toBeGreaterThan(0);
      expect(step.output.length).toBeGreaterThan(0);
    }
    expect(run.register_hash).toHaveLength(64);
  });

  it("ties both sides out on the rows it read, and says whether the total holds", () => {
    const run = runAgent("agent:recon", "", "group.controller");
    const findings = run.findings as {
      tie_out: { holds: boolean; rows_checked: number; rows_tied: number; side_a: number; side_b: number; net_difference: number };
    };
    expect(findings.tie_out.rows_checked).toBeGreaterThan(0);
    expect(findings.tie_out.rows_tied).toBe(findings.tie_out.rows_checked);
    expect(findings.tie_out.holds).toBe(true);
    expect(findings.tie_out.net_difference).toBeCloseTo(findings.tie_out.side_a - findings.tie_out.side_b, 2);
  });

  it("moves a work item through the same transition a person uses, and leaves it for a person", () => {
    const before = workflowQueue().filter((item) => item.state === "open").length;
    const run = runAgent("agent:recon", "", "group.controller");
    if (run.proposal) {
      const item = workflowQueue().find((row) => row.id === run.proposal!.work_item)!;
      expect(item.state).toBe("proposed");
      expect(item.proposed_by).toBe("agent:recon");
      expect(item.approved_by).toBeNull();
      expect(workflowQueue().filter((row) => row.state === "open").length).toBe(before - 1);
    }
    expect(run.approvals.attempted).toBe(false);
    expect(run.human_review.required).toBe(true);
    expect(run.human_review.state).toBe("pending");
  });

  it("audits the run against the requester", () => {
    const run = runAgent("agent:recon", "", "group.controller");
    const entries = tail(20);
    const found = entries.find((entry) => entry.action === "agent-run");
    expect(found?.object).toContain(run.id);
    expect(found?.actor).toBe("group.controller");
  });

  it("refuses to explain a variance whose drivers carry no amount, and names the missing field", () => {
    const run = runAgent("agent:variance", "", "group.controller");
    expect(run.status).toBe("refused");
    expect(run.verdict).toContain("escalate");
    expect((run.findings as { missing_field: string }).missing_field).toBe("driver amount");
    expect((run.findings as { drivers_named: number }).drivers_named).toBeGreaterThan(0);
    expect((run.findings as { drivers_with_amount: number }).drivers_with_amount).toBe(0);
  });

  it("refuses to draft an entry with no account pair, rather than inventing one", () => {
    const run = runAgent("agent:journal-entry", "", "group.controller");
    expect(run.status).toBe("refused");
    expect((run.findings as { missing_field: string }).missing_field).toBe("debit and credit account");
    expect((run.findings as { account_pair: string | null }).account_pair).toBeNull();
    expect(run.proposal).toBeNull();
  });

  it("cites the files every figure came from", () => {
    for (const agent of ["agent:recon", "agent:variance", "agent:journal-entry"]) {
      const run = runAgent(agent, "", "group.controller");
      expect(run.cites.length).toBeGreaterThanOrEqual(2);
      for (const cite of run.cites) {
        expect(cite.from.length).toBeGreaterThan(0);
        expect(cite.label.length).toBeGreaterThan(0);
      }
    }
  });

  it("counts the rows it read so a run's cost is not guessed", () => {
    const run = runAgent("agent:recon", "", "group.controller");
    expect(run.cost.rows_read).toBeGreaterThan(0);
  });

  it("keeps runs newest first and bounded", () => {
    for (let index = 0; index < 3; index += 1) runAgent("agent:recon", "", "group.controller");
    const runs = agentRuns();
    expect(runs).toHaveLength(3);
    expect(runs[0].started_at >= runs[2].started_at).toBe(true);
  });

  it("refuses an agent that is not runnable, and names the ones that are", () => {
    expect(() => runAgent("agent:marketing", "", "group.controller")).toThrowError(/no runnable agent/);
  });

  it("serves a run over HTTP and reports the storage it kept it in", async () => {
    await withServer(
      (app) => app.use("/api/model-risk", express.json(), agentRunsRouter()),
      async (base) => {
        const missing = await fetch(`${base}/api/model-risk/agent:recon/run`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({}),
        });
        expect(missing.status).toBe(401);

        const run = (await (
          await fetch(`${base}/api/model-risk/agent:recon/run`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ actor: "group.controller" }),
          })
        ).json()) as { ok: boolean; run: { id: string; steps: unknown[] } };
        expect(run.ok).toBe(true);
        expect(run.run.id).toMatch(/^RUN-/);

        const runs = (await (await fetch(`${base}/api/model-risk/runs`)).json()) as {
          total: number;
          storage: string;
          runs: { steps: { output: string }[] }[];
        };
        expect(runs.total).toBe(1);
        expect(runs.storage).toContain("memory");
        expect(runs.runs[0].steps.length).toBeGreaterThan(0);
      },
    );
  });
});

describe("the run against the snapshot it read", () => {
  it("proposes on a reconciliation that really has open breaks", () => {
    const run = runAgent("agent:recon", "", "group.controller");
    const findings = run.findings as { rec_id: string; open: number };
    const activity = activitySnapshot()!;
    const open = activity.breaks.filter((row) => row.rec_id === findings.rec_id && row.status !== "cleared");
    expect(findings.open).toBe(open.length);
  });
});
