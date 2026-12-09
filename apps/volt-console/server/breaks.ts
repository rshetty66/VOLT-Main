/**
 * The reconciliation-break inventory, read from the warehouse.
 *
 * Until this existed the console could only say "no break inventory in the warehouse", because none
 * did: the panels drew nothing rather than a zero. `databricks/16_build_recon_breaks.py` builds
 * `<catalog>.<schema>_close.fact_recon_break`, and every row it writes is labelled SYNTHETIC — the value
 * compared is the book's own journal value for that L1 process, and only the break rate is drawn.
 * This module carries that label through to the screen, so a figure read here is never presented as a
 * bank's actual break.
 *
 * Two rules:
 *
 *   missing table   say which table is missing and what builds it. Never an empty chart, never a zero.
 *   close day       derived here from the row's category with `closeStage`, the same rule that places
 *                   the workbook inventory. The table does not store a close day, so there is one rule.
 */
import { closeStage } from "./taxonomy.js";
import { runStatement } from "./warehouse.js";

const catalog = (): string => process.env.VOLT_DATABRICKS_CATALOG?.trim() || "workspace";
const closeSchema = (): string => process.env.VOLT_DATABRICKS_CLOSE_SCHEMA?.trim() || `${process.env.VOLT_DATABRICKS_SCHEMA?.trim() || "registry"}_close`;

export const breakTable = (): string => `${catalog()}.${closeSchema()}.fact_recon_break`;

const BUILD_NOTEBOOK = "databricks/16_build_recon_breaks.py";
const BUILD_COMMAND = "python databricks/21_run_notebook.py databricks/16_build_recon_breaks.py --catalog workspace --schema registry";

const int = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const AGE_BUCKETS = ["0-5", "6-30", "31-90", ">90"] as const;
type AgeBucket = (typeof AGE_BUCKETS)[number];

const bucketOf = (ageDays: number): AgeBucket => {
  if (ageDays <= 5) return "0-5";
  if (ageDays <= 30) return "6-30";
  if (ageDays <= 90) return "31-90";
  return ">90";
};

export interface BreakTotals {
  breaks: number;
  open: number;
  openValue: number;
  compared: number;
  rateBp: number;
}

export interface BreakView {
  available: boolean;
  table: string;
  /** 'SYNTHETIC', as the rows themselves state it. */
  basis: string | null;
  generator: string | null;
  seed: number | null;
  asOf: string | null;
  totals: BreakTotals;
  byCloseDay: Array<{ day: string; label: string; open: number; openValue: number; compared: number; rateBp: number; breaks: number }>;
  byAgeing: Array<{ bucket: AgeBucket; open: number; openValue: number }>;
  byTower: Array<{
    tower: string;
    compared: number;
    breakValue: number;
    rateBp: number;
    open: number;
    openValue: number;
    quarters: Array<{ quarter: string; rateBp: number }>;
  }>;
  quarters: string[];
  /** How much of the window is the book's own posting quarter and how much is derived from it. */
  anchorBasis: { book: number; derived: number };
  note: string;
  missing?: { table: string; notebook: string; command: string; detail: string };
}

const emptyTotals: BreakTotals = { breaks: 0, open: 0, openValue: 0, compared: 0, rateBp: 0 };

const unavailable = (detail: string): BreakView => ({
  available: false,
  table: breakTable(),
  basis: null,
  generator: null,
  seed: null,
  asOf: null,
  totals: emptyTotals,
  byCloseDay: [],
  byAgeing: [],
  byTower: [],
  quarters: [],
  anchorBasis: { book: 0, derived: 0 },
  note: "The break inventory has not been built in this warehouse, so nothing is drawn.",
  missing: { table: breakTable(), notebook: BUILD_NOTEBOOK, command: BUILD_COMMAND, detail },
});

let cache: { at: number; view: BreakView } | null = null;
const TTL_MS = 60_000;

export function clearBreakCache(): void {
  cache = null;
}

const read = async (what: string, statement: string) => {
  const result = await runStatement(statement, 2000);
  if (result.mode !== "live") throw new Error(`${what}: ${result.reason}`);
  return result.rows;
};

export async function breakView(): Promise<BreakView> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.view;

  const table = breakTable();
  let meta: Record<string, unknown>[];
  try {
    meta = await read("the break inventory", `SELECT count(*) AS breaks FROM ${table}`);
  } catch (failure) {
    const view = unavailable((failure as Error).message);
    cache = { at: Date.now(), view };
    return view;
  }
  if (int(meta[0]?.breaks) === 0) {
    const view = unavailable("the table exists and holds no row");
    cache = { at: Date.now(), view };
    return view;
  }

  const [head, byTowerQuarter, byCategory, basisRows, ageingRows] = await Promise.all([
    read(
      "the inventory's own label",
      `SELECT max(quarter) AS as_of, max(basis) AS basis, max(generator) AS generator, max(seed) AS seed
         FROM ${table}`,
    ),
    read(
      "break rate by process and quarter",
      `SELECT l1_process AS tower,
              quarter,
              count(*) AS breaks,
              sum(CASE WHEN status = 'OPEN' THEN 1 ELSE 0 END) AS open_breaks,
              sum(CASE WHEN status = 'OPEN' THEN break_value ELSE 0 END) AS open_value,
              sum(compared_value) AS compared,
              sum(break_value) AS break_value
         FROM ${table}
        GROUP BY 1, 2`,
    ),
    read(
      "breaks by category, for the close day",
      `SELECT category,
              count(*) AS breaks,
              sum(CASE WHEN status = 'OPEN' THEN 1 ELSE 0 END) AS open_breaks,
              sum(CASE WHEN status = 'OPEN' THEN break_value ELSE 0 END) AS open_value,
              sum(compared_value) AS compared,
              sum(break_value) AS break_value
         FROM ${table}
        GROUP BY 1`,
    ),
    read(
      "which quarters rest on the book's own postings",
      `SELECT anchor_basis, count(*) AS n FROM ${table} GROUP BY 1`,
    ),
    read(
      "open breaks by age",
      `SELECT CASE
                WHEN age_days <= 5 THEN '0-5'
                WHEN age_days <= 30 THEN '6-30'
                WHEN age_days <= 90 THEN '31-90'
                ELSE '>90'
              END AS bucket,
              count(*) AS open_breaks,
              sum(break_value) AS open_value
         FROM ${table}
        WHERE status = 'OPEN'
        GROUP BY 1`,
    ),
  ]);

  const anchorBasis = { book: 0, derived: 0 };
  for (const row of basisRows) {
    if (String(row.anchor_basis).toUpperCase() === "BOOK") anchorBasis.book += int(row.n);
    else anchorBasis.derived += int(row.n);
  }

  const quarters = [...new Set(byTowerQuarter.map((row) => String(row.quarter)))].sort();
  const towers = new Map<string, BreakView["byTower"][number]>();
  for (const row of byTowerQuarter) {
    const tower = String(row.tower ?? "unassigned");
    const entry = towers.get(tower) ?? {
      tower,
      compared: 0,
      breakValue: 0,
      rateBp: 0,
      open: 0,
      openValue: 0,
      quarters: [] as Array<{ quarter: string; rateBp: number }>,
    };
    entry.compared += Number(row.compared ?? 0);
    entry.breakValue += Number(row.break_value ?? 0);
    entry.open += int(row.open_breaks);
    entry.openValue += Number(row.open_value ?? 0);
    const comparedHere = Number(row.compared ?? 0);
    entry.quarters.push({
      quarter: String(row.quarter),
      rateBp: comparedHere > 0 ? Math.round((Number(row.break_value ?? 0) / comparedHere) * 10000 * 100) / 100 : 0,
    });
    towers.set(tower, entry);
  }
  for (const entry of towers.values()) {
    entry.rateBp = entry.compared > 0 ? Math.round((entry.breakValue / entry.compared) * 10000 * 100) / 100 : 0;
    entry.quarters.sort((a, b) => a.quarter.localeCompare(b.quarter));
  }

  // The close day comes from the category, through the rule that places the workbook inventory.
  const days = new Map<string, BreakView["byCloseDay"][number]>();
  for (const row of byCategory) {
    const placed = closeStage({ category: String(row.category ?? "") });
    const entry = days.get(placed.stage) ?? { day: placed.stage, label: placed.day, open: 0, openValue: 0, compared: 0, rateBp: 0, breaks: 0 };
    entry.open += int(row.open_breaks);
    entry.openValue += Number(row.open_value ?? 0);
    entry.compared += Number(row.compared ?? 0);
    entry.breaks += int(row.breaks);
    days.set(placed.stage, entry);
  }
  const byCloseDay = [...days.values()]
    .map((entry) => ({ ...entry, rateBp: entry.compared > 0 ? Math.round((entry.openValue / entry.compared) * 10000 * 100) / 100 : 0 }))
    .sort((a, b) => a.day.localeCompare(b.day));

  const ageingMap = new Map<string, { open: number; openValue: number }>();
  for (const row of ageingRows) {
    ageingMap.set(String(row.bucket ?? ""), { open: int(row.open_breaks), openValue: Number(row.open_value ?? 0) });
  }
  const byAgeing: BreakView["byAgeing"] = AGE_BUCKETS.map((bucket) => ({ bucket, ...(ageingMap.get(bucket) ?? { open: 0, openValue: 0 }) }));

  const towerList = [...towers.values()];
  const compared = towerList.reduce((total, entry) => total + entry.compared, 0);
  const broken = towerList.reduce((total, entry) => total + entry.breakValue, 0);
  const totals: BreakTotals = {
    breaks: [...days.values()].reduce((total, entry) => total + entry.breaks, 0),
    open: towerList.reduce((total, entry) => total + entry.open, 0),
    openValue: towerList.reduce((total, entry) => total + entry.openValue, 0),
    compared,
    rateBp: compared > 0 ? Math.round((broken / compared) * 10000 * 100) / 100 : 0,
  };

  const view: BreakView = {
    available: true,
    table,
    basis: head[0]?.basis ? String(head[0].basis) : null,
    generator: head[0]?.generator ? String(head[0].generator) : null,
    seed: head[0]?.seed === null || head[0]?.seed === undefined ? null : int(head[0].seed),
    asOf: head[0]?.as_of ? String(head[0].as_of) : null,
    totals,
    byCloseDay,
    byAgeing,
    byTower: towerList.sort((a, b) => b.openValue - a.openValue),
    quarters,
    anchorBasis,
    note:
      "Every row is SYNTHETIC and says so: the value compared is the book's own journal value for that process and quarter, and the break rate is drawn from a seeded rule. The close day is derived from the category, not stored.",
  };
  cache = { at: Date.now(), view };
  return view;
}

export interface BreakRow {
  breakId: string;
  quarter: string;
  tower: string;
  category: string;
  pattern: string;
  status: string;
  opened: string;
  cleared: string | null;
  ageDays: number;
  aged: AgeBucket;
  compared: number;
  breakValue: number;
  rateBp: number;
  owner: string;
  rootCause: string;
}

/** The breaks behind one figure, so a reader can open the row that produced it. */
export async function breakRows(filter: { tower?: string; closeDay?: string; bucket?: string; quarter?: string; limit?: number }): Promise<{ rows: BreakRow[]; total: number; table: string }> {
  const table = breakTable();
  const where: string[] = [];
  if (filter.tower) where.push(`l1_process = '${filter.tower.replace(/'/g, "''")}'`);
  if (filter.quarter) where.push(`quarter = '${filter.quarter.replace(/'/g, "''")}'`);
  if (filter.closeDay) {
    const categories = categoriesForDay(filter.closeDay);
    if (categories.length === 0) return { rows: [], total: 0, table };
    where.push(`category IN (${categories.map((category) => `'${category.replace(/'/g, "''")}'`).join(", ")})`);
  }
  if (filter.bucket) {
    const bounds: Record<string, string> = { "0-5": "age_days <= 5", "6-30": "age_days BETWEEN 6 AND 30", "31-90": "age_days BETWEEN 31 AND 90", ">90": "age_days > 90" };
    const range = bounds[filter.bucket];
    if (range) where.push(`status = 'OPEN' AND ${range}`);
  }
  const clause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  const limit = Math.min(Math.max(filter.limit ?? 50, 1), 200);
  const rows = await read(
    "the breaks behind the figure",
    `SELECT break_id, quarter, l1_process, category, pattern, status, opened_date, cleared_date, age_days,
            compared_value, break_value, break_rate_bp, owner, root_cause
       FROM ${table} ${clause}
      ORDER BY break_value DESC
      LIMIT ${limit}`,
  );
  const total = int(
    (
      await read("how many breaks the filter holds", `SELECT count(*) AS n FROM ${table} ${clause}`)
    )[0]?.n,
  );
  return {
    table,
    total,
    rows: rows.map((row) => ({
      breakId: String(row.break_id),
      quarter: String(row.quarter),
      tower: String(row.l1_process),
      category: String(row.category),
      pattern: String(row.pattern),
      status: String(row.status),
      opened: String(row.opened_date),
      cleared: row.cleared_date === null || row.cleared_date === undefined ? null : String(row.cleared_date),
      ageDays: int(row.age_days),
      aged: bucketOf(int(row.age_days)),
      compared: Number(row.compared_value ?? 0),
      breakValue: Number(row.break_value ?? 0),
      rateBp: Number(row.break_rate_bp ?? 0),
      owner: String(row.owner ?? ""),
      rootCause: String(row.root_cause ?? ""),
    })),
  };
}

/** The workbook categories that belong to one close day, for the drill filter. */
function categoriesForDay(day: string): string[] {
  const categories = [
    "Subledger to GL",
    "Transaction matching",
    "Balance substantiation",
    "Recalculation",
    "Roll-forward",
    "Report and disclosure tie-out",
    "Regulatory return reconciliation",
    "Intercompany and eliminations",
    "Reference and master data",
    "Interface and data completeness",
    "Position and holdings",
  ];
  return categories.filter((category) => closeStage({ category }).stage === day);
}
