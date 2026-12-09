/**
 * GET /api/workforce: the finance workforce tables from Databricks (headcount by domain, channel and location, and the
 * activity catalogue), for tab [03]'s Operating model view. Until Rakesh creates the tables, it answers with the
 * synthetic sample in knowledge/workforce/demo-workforce.json, marked mode "demo" so the screen labels it.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Router } from "express";
import { runStatement } from "./warehouse.js";
import type { ActivityRow, HeadcountRow, Workforce } from "../shared/workforce.js";

const catalog = (): string => process.env.VOLT_DATABRICKS_CATALOG?.trim() || "workspace";
const schema = (): string => process.env.VOLT_DATABRICKS_WORKFORCE_SCHEMA?.trim() || "registry_workforce";
const table = (name: string) => `${catalog()}.${schema()}.${name}`;
const DEMO = path.join(path.dirname(fileURLToPath(import.meta.url)), "knowledge", "workforce", "demo-workforce.json");

const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));

export function demoWorkforce(reason: string): Workforce {
  const d = JSON.parse(fs.readFileSync(DEMO, "utf8")) as { period: string; headcount: HeadcountRow[]; activities: ActivityRow[] };
  return { mode: "demo", reason, period: d.period, headcount: d.headcount, activities: d.activities, sources: ["Demo assumptions (synthetic workforce sample)"] };
}

export async function readWorkforce(): Promise<Workforce> {
  const hcSql = `SELECT period, scenario, entity_code, domain_id, apqc_id, delivery_channel, location_type, fte, headcount, annual_cost_cad FROM ${table("fact_finance_headcount")} WHERE period = (SELECT max(period) FROM ${table("fact_finance_headcount")})`;
  let hc;
  try {
    hc = await runStatement(hcSql, 5000);
  } catch (err) {
    return demoWorkforce(`the headcount table could not be read: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (hc.mode === "snapshot") return demoWorkforce(hc.reason);
  if (!hc.rows.length) return demoWorkforce(`${table("fact_finance_headcount")} holds no row`);
  const period = s(hc.rows[0].period);
  const headcount = hc.rows.map((r) => ({
    period: s(r.period), scenario: s(r.scenario), entity_code: s(r.entity_code), domain_id: s(r.domain_id), apqc_id: s(r.apqc_id),
    delivery_channel: s(r.delivery_channel), location_type: s(r.location_type), fte: n(r.fte), headcount: n(r.headcount), annual_cost_cad: n(r.annual_cost_cad),
  })) as HeadcountRow[];
  let activities: ActivityRow[] = [];
  const sources = [table("fact_finance_headcount")];
  try {
    const a = await runStatement(`SELECT period, domain_id, activity, category, improvement_lever, ai_potential, fte, annual_cost_cad, automation_pct_assumption, fte_released FROM ${table("fact_finance_activity")} WHERE period = '${period.replace(/'/g, "''")}'`, 5000);
    if (a.mode === "live") {
      activities = a.rows.map((r) => ({
        period: s(r.period), domain_id: s(r.domain_id), activity: s(r.activity), category: s(r.category), improvement_lever: s(r.improvement_lever),
        ai_potential: s(r.ai_potential), fte: n(r.fte), annual_cost_cad: n(r.annual_cost_cad), automation_pct_assumption: n(r.automation_pct_assumption), fte_released: n(r.fte_released),
      })) as ActivityRow[];
      sources.push(table("fact_finance_activity"));
    }
  } catch {
    // The activity table is optional: without it the view shows headcount and leaves released capacity empty.
  }
  return { mode: "live", period, headcount, activities, sources };
}

export const workforceRouter = () => {
  const router = Router();
  router.get("/", async (_req, res) => {
    try {
      res.json(await readWorkforce());
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  return router;
};
