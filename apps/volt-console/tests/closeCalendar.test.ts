import express from "express";
import type { AddressInfo } from "node:net";
import { beforeEach, describe, expect, it } from "vitest";
import { STAGES, calendarView, closeCalendarRouter, configure, resetCalendar, validate } from "../server/closeCalendar";
import { resetAudit, tail } from "../server/audit";
import { closeStage, taxonomySnapshot } from "../server/taxonomy";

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

const taxonomy = taxonomySnapshot()!;
const aP1 = taxonomy.reconciliations.find((row) => row.priority === "P1")!;
const aNonP1 = taxonomy.reconciliations.find((row) => row.priority !== "P1")!;

beforeEach(() => {
  resetCalendar();
  resetAudit();
});

describe("the close calendar before anyone configures it", () => {
  it("says it is the rule's proposal, with no name against it", () => {
    const view = calendarView();
    expect(view.mode).toBe("proposed by rule");
    expect(view.configured_by).toBeNull();
    expect(view.checks.every((check) => check.result === "not configured")).toBe(true);
    expect(view.proposed_rule.length).toBeGreaterThan(60);
  });

  it("states where a configuration would be kept", () => {
    const view = calendarView();
    expect(typeof view.storage.durable).toBe("boolean");
    if (view.storage.durable) expect(view.storage.path).toContain("close-calendar.json");
  });
});

describe("constraints on a change", () => {
  it("refuses an empty change", () => {
    const checked = validate({});
    expect(checked.ok).toBe(false);
    expect(checked.problems[0]).toContain("nothing to change");
  });

  it("refuses a close day on a weekend", () => {
    const checked = validate({ dates: { BD0: "2026-12-05" } }); // a Saturday
    expect(checked.ok).toBe(false);
    expect(checked.problems.some((problem) => problem.includes("weekend"))).toBe(true);
  });

  it("refuses a date that is not a date", () => {
    const checked = validate({ dates: { BD0: "5 December" } });
    expect(checked.problems.some((problem) => problem.includes("not a date"))).toBe(true);
  });

  it("refuses a close that runs backwards", () => {
    const checked = validate({ dates: { BD1: "2026-12-10", BD2: "2026-12-09" } });
    expect(checked.problems.some((problem) => problem.includes("runs backwards"))).toBe(true);
  });

  it("accepts dates in order", () => {
    const checked = validate({ dates: { BD0: "2026-12-01", BD1: "2026-12-02", BD2: "2026-12-03" } });
    expect(checked.ok).toBe(true);
  });

  it("refuses a placement for a row the inventory does not carry", () => {
    const checked = validate({ placements: { "REC-NOT-THERE": "BD2" }, reason: "test" });
    expect(checked.problems.some((problem) => problem.includes("not in the inventory"))).toBe(true);
  });

  it("refuses a stage that is not a close day", () => {
    const checked = validate({ placements: { [aNonP1.rec_id]: "BD9" }, reason: "test" });
    expect(checked.problems.some((problem) => problem.includes("not a close day"))).toBe(true);
  });

  it("refuses a move of more than two stages", () => {
    const proposed = closeStage(aNonP1).stage as string;
    const far = STAGES[Math.min(STAGES.indexOf(proposed as never) + 3, STAGES.length - 1)];
    const checked = validate({ placements: { [aNonP1.rec_id]: far }, reason: "test" });
    expect(checked.problems.some((problem) => problem.includes("more than two"))).toBe(true);
  });

  it("refuses a move with no reason stated", () => {
    const proposed = closeStage(aNonP1).stage as string;
    const next = STAGES[Math.min(STAGES.indexOf(proposed as never) + 1, STAGES.length - 1)];
    const checked = validate({ placements: { [aNonP1.rec_id]: next } });
    expect(checked.problems.some((problem) => problem.includes("no reason stated"))).toBe(true);
  });

  it("refuses to let a P1 control land after BD3", () => {
    const checked = validate({ placements: { [aP1.rec_id]: "BD6" }, reason: "moved for the test" });
    expect(checked.problems.some((problem) => problem.includes("P1"))).toBe(true);
  });
});

describe("configuring the calendar", () => {
  it("accepts a valid change, names who made it, and says why", () => {
    const result = configure({
      actor: "group.controller",
      reason: "the intercompany desk closes early this month",
      dates: { BD0: "2026-12-01", BD3: "2026-12-04" },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.view.mode).toBe("configured");
    expect(result.view.configured_by).toBe("group.controller");
    expect(result.view.reason).toContain("intercompany desk");
    expect(result.view.dates.BD0).toBe("2026-12-01");
    expect(result.view.checks.every((check) => check.result === "pass")).toBe(true);
  });

  it("shows the rows it moved, against the rule's own placement", () => {
    const proposed = closeStage(aNonP1).stage as string;
    const next = STAGES[Math.min(STAGES.indexOf(proposed as never) + 1, STAGES.length - 1)];
    const result = configure({
      actor: "group.controller",
      reason: "the tower asked for it a day later",
      placements: { [aNonP1.rec_id]: next },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const moved = result.view.moved.find((row) => row.id === aNonP1.rec_id);
    expect(moved).toBeDefined();
    expect(moved!.from).toBe(proposed);
    expect(moved!.to).toBe(next);
  });

  it("records a refusal with the rule it broke, and changes nothing", () => {
    const result = configure({ actor: "group.controller", dates: { BD0: "2026-12-05" } });
    expect(result.ok).toBe(false);
    const view = calendarView();
    expect(view.mode).toBe("proposed by rule");
    expect(view.refused.length).toBe(1);
    expect(view.refused[0].detail).toContain("weekend");
    const entry = tail(5).find((row) => row.action === "configure-calendar");
    expect(entry?.outcome).toBe("denied");
    expect(entry?.actor).toBe("group.controller");
  });

  it("audits an accepted change against the person who made it", () => {
    configure({ actor: "group.controller", reason: "one day earlier", dates: { BD0: "2026-12-01" } });
    const entry = tail(5).find((row) => row.action === "configure-calendar");
    expect(entry?.outcome).toBe("allowed");
    expect(entry?.detail).toContain("one day earlier");
  });

  it("merges a second change into the first rather than replacing it", () => {
    configure({ actor: "group.controller", reason: "first", dates: { BD0: "2026-12-01" } });
    configure({ actor: "group.controller", reason: "second", dates: { BD1: "2026-12-02" } });
    const view = calendarView();
    expect(view.dates.BD0).toBe("2026-12-01");
    expect(view.dates.BD1).toBe("2026-12-02");
  });
});

describe("the calendar over HTTP", () => {
  it("serves the view, and refuses a change with no name against it", async () => {
    await withServer((app) => app.use("/api/close", closeCalendarRouter()), async (base) => {
      const view = (await (await fetch(`${base}/api/close/calendar`)).json()) as { mode: string };
      expect(view.mode).toBe("proposed by rule");

      const anonymous = await fetch(`${base}/api/close/calendar`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ dates: { BD0: "2026-12-01" } }),
      });
      expect(anonymous.status).toBe(401);
    });
  });

  it("refuses an impossible calendar with 422 and the rules it broke", async () => {
    await withServer((app) => app.use("/api/close", closeCalendarRouter()), async (base) => {
      const response = await fetch(`${base}/api/close/calendar`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ actor: "group.controller", dates: { BD2: "2026-12-01", BD1: "2026-12-04" } }),
      });
      expect(response.status).toBe(422);
      const body = (await response.json()) as { problems: string[] };
      expect(body.problems.some((problem) => problem.includes("runs backwards"))).toBe(true);
    });
  });

  it("accepts a valid calendar with 200", async () => {
    await withServer((app) => app.use("/api/close", closeCalendarRouter()), async (base) => {
      const response = await fetch(`${base}/api/close/calendar`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ actor: "group.controller", reason: "tested", dates: { BD0: "2026-12-01" } }),
      });
      expect(response.status).toBe(200);
      const body = (await response.json()) as { ok: boolean; calendar: { mode: string; configured_by: string } };
      expect(body.ok).toBe(true);
      expect(body.calendar.mode).toBe("configured");
      expect(body.calendar.configured_by).toBe("group.controller");
    });
  });
});
