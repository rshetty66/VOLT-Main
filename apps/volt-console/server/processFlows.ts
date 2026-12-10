/**
 * Process flows pillar: the close as a swimlane, current state and future state, read from Databricks.
 *
 *   workspace.registry_close.dim_close_stage       BD0-BD7, their names and purpose
 *   workspace.registry_close.fact_close_task       the tasks of the latest period: owner role, status, due day
 *   workspace.registry_close.fact_close_forecast   cumulative completion by banking day ("play the close day")
 *
 * Nothing is invented. With no warehouse configured, the committed snapshot only carries task counts per stage,
 * so the screen draws the stages with their counts and says that the task rows need the warehouse.
 *
 * The future state is a design statement, not data, so its rule travels with the payload and is shown on the
 * screen: a task that needs human judgement (approve, review, draft, sign-off) stays with its owner; every other
 * task moves to the Agentic AI lane, and its owner reviews the agent's evidence instead of doing the work.
 * PCF IDs come from the APQC PCF file through findPcfElement, never typed in.
 */
import { Router } from "express";
import { cite, findPcfElement } from "./pcf.js";
import { financeSnapshot } from "./finance.js";
import { runStatement } from "./warehouse.js";
import { AGENTIC_LANE, type ProcessFlow, type ProcessTask } from "../shared/processFlow.js";

export { AGENTIC_LANE };
export type { ProcessFlow, ProcessTask };

const catalog = (): string => process.env.VOLT_DATABRICKS_CATALOG?.trim() || "workspace";
const closeSchema = (): string => process.env.VOLT_DATABRICKS_CLOSE_SCHEMA?.trim() || "registry_close";
const close = () => `${catalog()}.${closeSchema()}`;

export const FUTURE_RULE =
  "Future state: a task that needs human judgement (approve, review, draft, sign-off) stays with its owner; every other task moves to the Agentic AI lane and its owner reviews the agent's evidence.";
const HUMAN = /\b(approve|review|draft|sign-off|sign off)\b/i;

/** The APQC PCF element each close stage belongs to, by hierarchy ID; resolved against the PCF file at runtime. */
const STAGE_PCF: Record<string, string> = {
  BD0: "9.3.2.2",
  BD1: "9.3.2.2",
  BD2: "9.3.2.6",
  BD3: "9.3.2.4",
  BD4: "9.7.4.6",
  BD5: "9.3.2.5",
  BD6: "9.3.2.7",
  BD7: "9.3.4.2",
};

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const pcfFor = (stage: string): string | null => {
  const e = STAGE_PCF[stage] ? findPcfElement(STAGE_PCF[stage]) : null;
  return e ? cite(e) : null;
};

export function futureLaneOf(task: { name: string; owner: string }): { lane: string; agentic: boolean } {
  return HUMAN.test(task.name) ? { lane: task.owner, agentic: false } : { lane: AGENTIC_LANE, agentic: true };
}

function fromSnapshot(reason: string): ProcessFlow {
  const snap = financeSnapshot();
  const rows = snap?.close?.tasks ?? [];
  return {
    mode: "snapshot",
    period: null,
    stages: rows.map((r) => ({ code: r.stage, name: r.stage, purpose: "", pcf: pcfFor(r.stage), tasks: r.tasks, complete: r.complete })),
    tasks: [],
    forecast: [],
    rule: FUTURE_RULE,
    sources: snap ? [`server/knowledge/finance/finance.json (snapshot of ${close()}.fact_close_task, ${snap.generated})`] : [],
    missing: [
      `Task rows, owners, stage names and the close-day forecast need the Databricks warehouse (${reason}). The snapshot only carries task counts per stage.`,
      ...(snap ? [] : ["No snapshot either: run databricks/wireframes/build_console_snapshot.py."]),
    ],
  };
}

export async function processFlow(): Promise<ProcessFlow> {
  const taskSql = `SELECT period_name, stage_code, task_name, task_type, owner_role, status, due_bd, completed_bd, evidence FROM ${close()}.fact_close_task WHERE period_name = (SELECT max(period_name) FROM ${close()}.fact_close_task)`;
  let first: Awaited<ReturnType<typeof runStatement>>;
  try {
    first = await runStatement(taskSql, 1000);
  } catch (err) {
    // A warehouse that is set but refuses the read (bad token, wrong warehouse id, missing table) used to answer 502
    // and blank the Close page. Draw the snapshot instead and say exactly what the warehouse answered.
    return fromSnapshot(`the warehouse read of ${close()}.fact_close_task failed: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (first.mode === "snapshot") return fromSnapshot(first.reason);

  const missing: string[] = [];
  const tasks: ProcessTask[] = first.rows.map((r) => {
    const t = { stage: str(r.stage_code), name: str(r.task_name), type: str(r.task_type), owner: str(r.owner_role) };
    const f = futureLaneOf(t);
    return { ...t, status: str(r.status), dueBd: num(r.due_bd), completedBd: num(r.completed_bd), evidence: str(r.evidence), futureLane: f.lane, agentic: f.agentic };
  });
  const period = first.rows.length ? str(first.rows[0].period_name) : null;
  if (!tasks.length) missing.push(`${close()}.fact_close_task holds no row.`);

  const read = async (label: string, sql: string) => {
    try {
      const r = await runStatement(sql, 1000);
      return r.mode === "live" ? r.rows : [];
    } catch (err) {
      missing.push(`${label} could not be read: ${err instanceof Error ? err.message : String(err)}`);
      return [];
    }
  };
  const stageRows = await read("The close stages", `SELECT stage_code, stage_name, purpose, stage_order FROM ${close()}.dim_close_stage ORDER BY stage_order`);
  const forecastRows = period
    ? await read("The close-day forecast", `SELECT banking_day, tasks_total, tasks_complete FROM ${close()}.fact_close_forecast WHERE period_name = '${period.replace(/'/g, "''")}' ORDER BY banking_day`)
    : [];

  const codes = stageRows.length ? stageRows.map((r) => str(r.stage_code)) : [...new Set(tasks.map((t) => t.stage))].sort();
  const stages = codes.map((code) => {
    const row = stageRows.find((r) => str(r.stage_code) === code);
    const own = tasks.filter((t) => t.stage === code);
    return { code, name: row ? str(row.stage_name) : code, purpose: row ? str(row.purpose) : "", pcf: pcfFor(code), tasks: own.length, complete: own.filter((t) => t.status === "COMPLETE").length };
  });

  return {
    mode: "live",
    period,
    stages,
    tasks,
    forecast: forecastRows.map((r) => ({ bd: num(r.banking_day) ?? 0, complete: num(r.tasks_complete) ?? 0, total: num(r.tasks_total) ?? 0 })),
    rule: FUTURE_RULE,
    sources: [`${close()}.fact_close_task`, `${close()}.dim_close_stage`, `${close()}.fact_close_forecast`, "APQC PCF (apqc_pcf data file)"],
    missing,
  };
}

export const processRouter = () => {
  const router = Router();
  router.get("/close", async (_req, res) => {
    try {
      res.json(await processFlow());
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  return router;
};
