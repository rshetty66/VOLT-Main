/**
 * The operating data of the reconciliation and variance inventory.
 *
 * `knowledge/taxonomy/process_activity.json` is synthetic (it says so, and names its seed),
 * but its arithmetic is not decorative: a period's break value is the sum of the absolute
 * differences of the breaks raised in it, and each tower total is the sum of its
 * reconciliations, so the screens can prove the tie all the way from a line to a quarter.
 *
 * Everything a reader would compute is computed here rather than stored: ageing buckets,
 * quarter on quarter and year on year, break rates, and exposure by close day. A percentage
 * with no prior period behind it is null, not zero, so the table can say "no comparative".
 *
 *   GET /api/process-activity/summary       totals, ageing, by tower, exposure by close day
 *   GET /api/process-activity/breaks        filtered break lines
 *   GET /api/process-activity/comparatives  quarters per tower, with QoQ and YoY
 *   GET /api/process-activity/variances     variance cases with their comparatives
 */
import fs from "node:fs";
import path from "node:path";
import express from "express";
import { fileURLToPath } from "node:url";
import { closeStage, taxonomySnapshot } from "./taxonomy";

const DATA_FILE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "knowledge/taxonomy/process_activity.json",
);

export type BreakRow = {
  break_id: string;
  rec_id: string;
  tower_code: string;
  category: string;
  pattern: string;
  priority: string;
  period: string;
  raised_on: string;
  age_days: number;
  side_a: string;
  side_b: string;
  amount_a: number;
  amount_b: number;
  difference: number;
  higher_side: "a" | "b";
  classification: "timing" | "adjustment required" | "investigate";
  status: "open" | "cleared" | "escalated";
  owner: string;
  root_cause: string;
  line_key: string;
};

export type VarianceCase = {
  var_id: string;
  tower_code: string;
  tower: string;
  variance_type: string;
  analysis: string;
  audience: string;
  owner: string;
  frequency: string;
  period: string;
  actual: number;
  prior_quarter: number;
  prior_year: number;
  plan: number;
  drivers: string[];
};

export type QuarterRow = {
  period: string;
  value_compared: number;
  break_count: number;
  break_value: number;
};

export type ActivitySnapshot = {
  generated: string;
  as_of: string;
  seed: number;
  synthetic: boolean;
  currency: string;
  unit: string;
  periods: string[];
  current_period: string;
  line_level_periods: string[];
  note: string;
  source: string;
  totals: {
    recon_periods: number;
    reconciliations_raising: number;
    breaks: number;
    variance_cases: number;
    periods: number;
  };
  towers: { code: string; tower: string; quarters: QuarterRow[] }[];
  breaks: BreakRow[];
  variance_cases: VarianceCase[];
  warnings: string[];
};

let snapshot: ActivitySnapshot | null = null;
let attempted = false;
let loadError = "";

function load(): ActivitySnapshot | null {
  if (attempted) return snapshot;
  attempted = true;
  try {
    snapshot = JSON.parse(fs.readFileSync(DATA_FILE, "utf8")) as ActivitySnapshot;
  } catch (failure) {
    loadError = (failure as Error).message;
    console.warn(
      `[process-activity] not loaded (${loadError}). Run databricks/wireframes/build_process_activity.py to write ${DATA_FILE}.`,
    );
  }
  return snapshot;
}

export const activitySnapshot = (): ActivitySnapshot | null => load();

export const AGE_BUCKETS = ["0-30", "31-60", "61-90", "90+"] as const;
export type AgeBucket = (typeof AGE_BUCKETS)[number];

/** Which ageing bucket a break falls in, from the days it has been open. */
export function ageBucket(ageDays: number): AgeBucket {
  if (ageDays <= 30) return "0-30";
  if (ageDays <= 60) return "31-60";
  if (ageDays <= 90) return "61-90";
  return "90+";
}

export const isOpen = (row: { status: string }) => row.status !== "cleared";

/**
 * Open exposure by age. Buckets partition the open breaks exactly: no break is counted twice,
 * and the exposures add to the total a reader sees at the top of the screen.
 */
export function ageing(breaks: BreakRow[]) {
  const rows = AGE_BUCKETS.map((bucket) => ({ bucket, count: 0, exposure: 0 }));
  const index = new Map(rows.map((row) => [row.bucket, row]));
  for (const item of breaks) {
    if (!isOpen(item)) continue;
    const bucket = index.get(ageBucket(item.age_days));
    if (!bucket) continue;
    bucket.count += 1;
    bucket.exposure += item.difference;
  }
  const total = rows.reduce((sum, row) => sum + row.exposure, 0);
  return rows.map((row) => ({ ...row, share: total === 0 ? 0 : row.exposure / total }));
}

const change = (current: number, prior: number | undefined): number | null =>
  prior === undefined || prior === 0 ? null : (current - prior) / prior;

/** A quarter, and how it moved against the previous one and the same one a year earlier. */
export function quarterComparatives(quarters: QuarterRow[]) {
  return quarters.map((row, index) => {
    const previous = index > 0 ? quarters[index - 1] : undefined;
    const lastYear = index >= 4 ? quarters[index - 4] : undefined;
    return {
      ...row,
      break_rate: row.value_compared === 0 ? null : row.break_value / row.value_compared,
      qoq_value: change(row.value_compared, previous?.value_compared),
      qoq_break_value: change(row.break_value, previous?.break_value),
      qoq_break_count: change(row.break_count, previous?.break_count),
      yoy_value: change(row.value_compared, lastYear?.value_compared),
      yoy_break_value: change(row.break_value, lastYear?.break_value),
      yoy_break_count: change(row.break_count, lastYear?.break_count),
    };
  });
}

/** The whole portfolio per quarter, summed across towers. */
export function portfolioQuarters(activity: ActivitySnapshot): QuarterRow[] {
  return activity.periods.map((period) => {
    let value = 0;
    let count = 0;
    let breaks = 0;
    for (const tower of activity.towers) {
      const quarter = tower.quarters.find((row) => row.period === period);
      if (!quarter) continue;
      value += quarter.value_compared;
      count += quarter.break_count;
      breaks += quarter.break_value;
    }
    return { period, value_compared: value, break_count: count, break_value: breaks };
  });
}

/** Open exposure grouped by the close day its reconciliation belongs to. */
export function exposureByCloseDay(activity: ActivitySnapshot) {
  const taxonomy = taxonomySnapshot();
  if (!taxonomy) return [];
  const stageOf = new Map(
    taxonomy.reconciliations.map((row) => [row.rec_id, closeStage(row)] as const),
  );
  const stages = new Map<string, { stage: string; day: string; why: string; count: number; exposure: number }>();
  for (const item of activity.breaks) {
    if (!isOpen(item)) continue;
    const placed = stageOf.get(item.rec_id);
    if (!placed) continue;
    const entry = stages.get(placed.stage) ?? {
      stage: placed.stage,
      day: placed.day,
      why: placed.why,
      count: 0,
      exposure: 0,
    };
    entry.count += 1;
    entry.exposure += item.difference;
    stages.set(placed.stage, entry);
  }
  return [...stages.values()].sort((a, b) => a.stage.localeCompare(b.stage));
}

/** A variance case with the comparatives a reviewer asks for. */
export function varianceComparatives(rows: VarianceCase[]) {
  return rows.map((row) => {
    const qoq = change(row.actual, row.prior_quarter);
    const yoy = change(row.actual, row.prior_year);
    const vsPlan = change(row.actual, row.plan);
    return {
      ...row,
      qoq,
      yoy,
      vs_plan: vsPlan,
      // The leave-alone band: a movement inside 5% quarter on quarter and 10% year on year
      // does not need a written explanation.
      needs_explanation: (yoy !== null && Math.abs(yoy) > 0.1) || (qoq !== null && Math.abs(qoq) > 0.05),
    };
  });
}

const matches = (row: Record<string, unknown>, needle: string) =>
  needle.length === 0 ||
  Object.values(row).some((value) => String(value ?? "").toLowerCase().includes(needle));

export const processActivityRouter = () => {
  const router = express.Router();

  const requireSnapshot = (_req: express.Request, res: express.Response, next: express.NextFunction) => {
    const data = load();
    if (!data) {
      res.status(503).json({
        error: "Process activity not built",
        detail: "Run databricks/wireframes/build_process_activity.py to write process_activity.json.",
        reason: loadError,
      });
      return;
    }
    next();
  };

  router.get("/summary", requireSnapshot, (_req, res) => {
    const data = activitySnapshot()!;
    const buckets = ageing(data.breaks);
    const open = data.breaks.filter(isOpen);
    res.json({
      generated: data.generated,
      as_of: data.as_of,
      seed: data.seed,
      synthetic: data.synthetic,
      currency: data.currency,
      unit: data.unit,
      note: data.note,
      source: data.source,
      current_period: data.current_period,
      periods: data.periods,
      line_level_periods: data.line_level_periods,
      totals: {
        ...data.totals,
        open_breaks: open.length,
        open_exposure: open.reduce((sum, row) => sum + row.difference, 0),
        lines_compared:
          data.towers.reduce(
            (sum, tower) => sum + (tower.quarters.find((q) => q.period === data.current_period)?.value_compared ?? 0),
            0,
          ),
      },
      ageing: buckets,
      byTower: data.towers.map((tower) => {
        const current = tower.quarters.find((q) => q.period === data.current_period);
        const open = data.breaks.filter((b) => isOpen(b) && b.tower_code === tower.code);
        return {
          code: tower.code,
          tower: tower.tower,
          value_compared: current?.value_compared ?? 0,
          break_count: current?.break_count ?? 0,
          break_value: current?.break_value ?? 0,
          open_breaks: open.length,
          open_exposure: open.reduce((sum, row) => sum + row.difference, 0),
        };
      }),
      exposureByCloseDay: exposureByCloseDay(data),
      classifications: ["timing", "adjustment required", "investigate"].map((classification) => {
        const rows = open.filter((row) => row.classification === classification);
        return {
          classification,
          count: rows.length,
          exposure: rows.reduce((sum, row) => sum + row.difference, 0),
        };
      }),
      warnings: data.warnings,
    });
  });

  router.get("/breaks", requireSnapshot, (req, res) => {
    const data = activitySnapshot()!;
    const period = String(req.query.period ?? "");
    const tower = String(req.query.tower ?? "").toUpperCase();
    const status = String(req.query.status ?? "");
    const classification = String(req.query.classification ?? "");
    const bucket = String(req.query.bucket ?? "");
    const q = String(req.query.q ?? "").trim().toLowerCase();
    const limit = Math.min(Number(req.query.limit ?? 200) || 200, 906);

    const rows = data.breaks
      .filter(
        (row) =>
          (!period || row.period === period) &&
          (!tower || row.tower_code.toUpperCase() === tower) &&
          (!status || (status === "unresolved" ? isOpen(row) : row.status === status)) &&
          (!classification || row.classification === classification) &&
          (!bucket || ageBucket(row.age_days) === bucket) &&
          matches(row as unknown as Record<string, unknown>, q),
      )
      .sort((a, b) => b.difference - a.difference);
    res.json({ total: rows.length, returned: Math.min(rows.length, limit), rows: rows.slice(0, limit) });
  });

  router.get("/comparatives", requireSnapshot, (req, res) => {
    const data = activitySnapshot()!;
    const tower = String(req.query.tower ?? "").toUpperCase();
    if (!tower || tower === "ALL") {
      res.json({
        tower: "ALL",
        synthetic: data.synthetic,
        current_period: data.current_period,
        periods: data.periods,
        rows: quarterComparatives(portfolioQuarters(data)),
        // The current quarter for every tower, so the table can rank them on one screen.
        towers: data.towers.map((entry) => {
          const series = quarterComparatives(entry.quarters);
          return { code: entry.code, tower: entry.tower, ...series[series.length - 1] };
        }),
      });
      return;
    }
    const found = data.towers.find((row) => row.code === tower);
    if (!found) {
      res.status(404).json({ error: "No such tower", tower, known: data.towers.map((row) => row.code) });
      return;
    }
    res.json({
      tower: found.code,
      tower_name: found.tower,
      synthetic: data.synthetic,
      periods: data.periods,
      rows: quarterComparatives(found.quarters),
    });
  });

  router.get("/variances", requireSnapshot, (req, res) => {
    const data = activitySnapshot()!;
    const tower = String(req.query.tower ?? "").toUpperCase();
    const q = String(req.query.q ?? "").trim().toLowerCase();
    const flag = String(req.query.flag ?? "");
    const limit = Math.min(Number(req.query.limit ?? 200) || 200, 135);

    const rows = varianceComparatives(data.variance_cases)
      .filter(
        (row) =>
          (!tower || row.tower_code.toUpperCase() === tower) &&
          (!flag || (flag === "explain" ? row.needs_explanation : !row.needs_explanation)) &&
          matches(row as unknown as Record<string, unknown>, q),
      )
      .sort((a, b) => Math.abs(b.yoy ?? 0) - Math.abs(a.yoy ?? 0));
    res.json({ total: rows.length, returned: Math.min(rows.length, limit), rows: rows.slice(0, limit) });
  });

  return router;
};
