import express from "express";
import type { AddressInfo } from "node:net";
import { beforeEach, describe, expect, it } from "vitest";
import { accessRouter, can, mayRead, scopeFor, scoped } from "../server/access";
import { auditRouter, record, resetAudit, tail, tamper, verify } from "../server/audit";
import { RATE_PER_KB, RATE_PER_ROW, costRouter, costSummary, countRows, recordCost, resetCost } from "../server/cost";
import { resetWorkflow, routingRule, transition, workflowQueue } from "../server/workflow";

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

describe("scope", () => {
  it("gives a known user their role and the lines of business it may read", () => {
    const scope = scopeFor("group.controller");
    expect(scope.role).toBe("group-controller");
    expect(scope.lobs).toContain("Retail");
    expect(scope.kind).toBe("person");
    expect(scope.unrecognised).toBe(false);
  });

  it("gives an unknown caller the narrowest role, not the widest", () => {
    const scope = scopeFor("someone-from-the-street");
    expect(scope.unrecognised).toBe(true);
    expect(scope.role).toBe("analyst");
    expect(scope.lobs).toHaveLength(1);
    expect(scope.lobs).not.toContain("Capital Markets");
  });

  it("treats an agent as an actor with fewer rights than a person", () => {
    const agent = scopeFor("agent:recon");
    expect(agent.kind).toBe("agent");
    expect(can(agent, "propose")).toBe(true);
    expect(can(agent, "approve")).toBe(false);
    expect(can(agent, "resolve")).toBe(false);
    expect(can(agent, "escalate")).toBe(false);
  });

  it("refuses to read a line of business outside the scope, and keeps the rest", () => {
    const analyst = scopeFor("someone-from-the-street");
    expect(mayRead(analyst, "Retail")).toBe(true);
    expect(mayRead(analyst, "Capital Markets")).toBe(false);
    const rows = [{ lob: "Retail" }, { lob: "Capital Markets" }, { lob: "Commercial" }];
    expect(scoped(analyst, rows)).toHaveLength(1);
    const group = scopeFor("group.controller");
    expect(scoped(group, rows)).toHaveLength(3);
  });

  it("serves the caller's own scope", async () => {
    await withServer(
      (app) => app.use("/api/access", accessRouter()),
      async (base) => {
        const body = await (await fetch(`${base}/api/access/me`, { headers: { "x-volt-actor": "agent:variance" } })).json();
        expect(body.kind).toBe("agent");
        expect(body.availableRoles.length).toBeGreaterThan(3);
        expect(body.note.length).toBeGreaterThan(20);
      },
    );
  });
});

describe("the audit trail", () => {
  beforeEach(() => resetAudit());

  it("chains every entry to the one before it", () => {
    record({ actor: "group.controller", role: "group-controller", action: "propose", object: "WI-0001" });
    record({ actor: "agent:recon", role: "agent", action: "propose", object: "WI-0002" });
    const chain = verify();
    expect(chain.ok).toBe(true);
    expect(chain.entries).toBe(2);
    expect(chain.brokenAt).toBeNull();
  });

  it("catches an edited entry, which is the point of a chain", () => {
    record({ actor: "group.controller", role: "group-controller", action: "approve", object: "WI-0001" });
    record({ actor: "group.controller", role: "group-controller", action: "resolve", object: "WI-0001" });
    const before = verify();
    expect(before.ok).toBe(true);
    expect(tamper(1, "edited after the fact")).toBe(true);
    const broken = verify();
    expect(broken.ok).toBe(false);
    expect(broken.brokenAt).toBe(1);
  });

  it("reports denials with the same weight as successes", () => {
    record({ actor: "agent:recon", role: "agent", action: "approve", object: "WI-0003", outcome: "denied" });
    const denied = tail(10, { outcome: "denied" });
    expect(denied).toHaveLength(1);
    expect(denied[0].outcome).toBe("denied");
  });

  it("serves the tail and the chain state", async () => {
    record({ actor: "group.controller", role: "group-controller", action: "comment", object: "WI-0001", detail: "looked at it" });
    await withServer(
      (app) => app.use("/api/audit", auditRouter()),
      async (base) => {
        const body = await (await fetch(`${base}/api/audit?limit=5`)).json();
        expect(body.count).toBe(1);
        expect(body.chain.ok).toBe(true);
        expect(body.entries[0].detail).toBe("looked at it");
      },
    );
  });
});

describe("the workflow engine", () => {
  beforeEach(() => {
    resetAudit();
    resetWorkflow();
  });

  it("seeds from the activity snapshot and routes by size and age", () => {
    const items = workflowQueue();
    expect(items.length).toBeGreaterThan(5);
    expect(routingRule().length).toBeGreaterThan(60);
    for (const item of items) {
      expect(["analyst", "controller", "group-controller"]).toContain(item.routed_to);
      expect(item.routing_reason.length).toBeGreaterThan(20);
      if (item.amount >= 25_000_000) expect(item.routed_to).toBe("group-controller");
      if (item.amount < 1_000_000 && item.age_days <= 30) expect(item.routed_to).toBe("analyst");
    }
  });

  it("walks open to proposed to approved to resolved, in that order only", () => {
    // The intended split: the agent proposes, the person approves and resolves. A person
    // proposing their own work cannot also approve it, which the next test covers.
    const item = workflowQueue()[0];
    const agent = scopeFor("agent:recon");
    const human = scopeFor("group.controller");
    expect(transition(item.id, "resolve", human).ok).toBe(false);
    expect(transition(item.id, "propose", agent).ok).toBe(true);
    expect(item.state).toBe("proposed");
    expect(item.proposed_by).toBe("agent:recon");
    expect(transition(item.id, "resolve", human).ok).toBe(false);
    expect(transition(item.id, "approve", human).ok).toBe(true);
    expect(transition(item.id, "resolve", human).ok).toBe(true);
    expect(item.state).toBe("resolved");
    expect(item.approved_by).toBe("group.controller");
  });

  it("refuses an agent that tries to approve, and records the refusal", () => {
    const item = workflowQueue()[1];
    const agent = scopeFor("agent:journal-entry");
    const result = transition(item.id, "approve", agent);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(403);
    expect(tail(5, { outcome: "denied" }).length).toBeGreaterThan(0);
  });

  it("refuses a proposer who then tries to approve their own work", () => {
    const item = workflowQueue()[2];
    const controller = scopeFor("group.controller");
    expect(transition(item.id, "propose", controller).ok).toBe(true);
    const self = transition(item.id, "approve", controller);
    expect(self.ok).toBe(false);
    if (!self.ok) expect(self.reason).toContain("segregation of duties");
  });

  it("audits every successful transition with the actor and the state it moved", () => {
    const item = workflowQueue()[3];
    transition(item.id, "propose", scopeFor("group.controller"), "evidence attached");
    const entries = tail(5);
    expect(entries[0].action).toBe("propose");
    expect(entries[0].detail).toBe("evidence attached");
    expect(item.history.some((row) => row.action === "propose")).toBe(true);
  });

  it("refuses an unknown work item", () => {
    const result = transition("WI-9999", "propose", scopeFor("group.controller"));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(404);
  });
});

describe("cost metering", () => {
  beforeEach(() => resetCost());

  it("counts the rows a body actually carries", () => {
    expect(countRows({ rows: [1, 2, 3], nested: { books: [1, 2] } })).toBe(5);
    expect(countRows({ scalar: 1 })).toBe(0);
  });

  it("accumulates per route, and the total is the sum of the routes", () => {
    recordCost("GET /api/x", 100, 2048);
    recordCost("GET /api/x", 50, 1024);
    recordCost("GET /api/y", 10, 256);
    const summary = costSummary();
    const x = summary.routes.find((row) => row.route === "GET /api/x")!;
    expect(x.calls).toBe(2);
    expect(x.rows).toBe(150);
    expect(x.cost).toBeCloseTo(150 * RATE_PER_ROW + (3072 / 1024) * RATE_PER_KB, 10);
    const summed = summary.routes.reduce((sum, row) => sum + row.cost, 0);
    expect(summary.totals.cost).toBeCloseTo(summed, 12);
  });

  it("says it is an estimate and states its basis", async () => {
    recordCost("GET /api/finance/coverage", 26, 8000);
    await withServer(
      (app) => app.use("/api/usage", costRouter()),
      async (base) => {
        const body = await (await fetch(`${base}/api/usage/cost`)).json();
        expect(body.estimate).toBe(true);
        expect(body.basis).toContain("per returned row");
        expect(body.routes[0].calls).toBe(1);
        expect(body.totals.cost).toBeGreaterThan(0);
        expect(body.totals.rows).toBe(26);
      },
    );
  });
});
