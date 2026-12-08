/**
 * The figures the screen reads from the warehouse rather than from the committed snapshot.
 *
 * The product view is built from the registry files in this repository, which is the right default:
 * it is complete, it costs nothing, and it renders when no credential is set. But a reader is
 * entitled to know whether a number came from the book on Databricks or from a file committed on a
 * date, so this module asks the warehouse for the figures it can answer — the event catalogue, the
 * journals, the lines, the trial balance and the divergence register — and hands them back with the
 * statement, the row count and the read time for each.
 *
 * Three rules hold:
 *
 *   read-only     nothing here writes; every statement goes through the seam's read-only guard
 *   never pretend a failed read succeeded   a query that fails is recorded as an error, and the
 *              figures it would have supplied stay snapshot rather than silently defaulting to zero
 *   cached briefly   60 seconds, because six tabs open on one payload should not mean six queries
 *
 * The schema names are VOLT's own model, laid out in the workspace: `registry` for the event
 * catalogue and the archetypes, `registry_r2r` for the book. A different layout is one constant.
 */
import { runStatement, warehouseStatus } from "./warehouse.js";

/**
 * Where the tables live. Read on every call rather than at import, so a changed environment takes
 * effect on the next request instead of the next restart, and so this can be pointed at another
 * layout without a code edit.
 */
const catalog = (): string => process.env.VOLT_DATABRICKS_CATALOG?.trim() || "workspace";
const schemaRegistry = (): string => process.env.VOLT_DATABRICKS_SCHEMA?.trim() || "registry";
const schemaR2r = (): string => process.env.VOLT_DATABRICKS_R2R_SCHEMA?.trim() || "registry_r2r";

export type FigureSource = "live" | "snapshot";

export interface LiveFacts {
  /** Which figures came back from the warehouse, and which stayed on the committed snapshot. */
  byFigure: Record<string, FigureSource>;
  readAt: string;
  catalog: string;
  eventsTotal: number | null;
  eventsByProduct: Record<string, number>;
  journals: number | null;
  journalLines: number | null;
  trialBalance: number | null;
  gaapDiffs: number | null;
  statements: { what: string; sql: string; rows: number; ms: number }[];
  /** Set when a read failed: the figures it would have supplied stay on the snapshot. */
  error: string | null;
}

const figures = (entries: Record<string, FigureSource>): Record<string, FigureSource> => entries;

let cache: { at: number; facts: LiveFacts | null } | null = null;
const TTL_MS = 60_000;

/** Test hook: drop the cached read so the next call goes to the warehouse. */
export const clearFactsCache = (): void => {
  cache = null;
};

const scalar = (rows: Record<string, unknown>[], key: string): number | null => {
  const value = rows[0]?.[key];
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

export async function warehouseFacts(): Promise<LiveFacts | null> {
  const status = warehouseStatus();
  if (!status.configured) return null;
  if (cache && Date.now() - cache.at < TTL_MS) return cache.facts;

  const statements: LiveFacts["statements"] = [];
  const problems: string[] = [];
  const byFigure = figures({
    events: "snapshot",
    journals: "snapshot",
    journalLines: "snapshot",
    trialBalance: "snapshot",
    gaapDiffs: "snapshot",
  });

  const ask = async (what: string, sql: string, limit: number): Promise<Record<string, unknown>[] | null> => {
    try {
      const result = await runStatement(sql, limit);
      if (result.mode !== "live") {
        problems.push(`${what}: ${result.reason}`);
        return null;
      }
      statements.push({ what, sql, rows: result.rows.length, ms: result.duration_ms });
      return result.rows;
    } catch (failure) {
      problems.push(`${what}: ${(failure as Error).message}`);
      return null;
    }
  };

  // One query for the event catalogue's product split, one for the four scalars.
  const eventRows = await ask(
    "events per product",
    `SELECT prd_id AS prd, count(*) AS n FROM ${catalog()}.${schemaRegistry()}.evt_event_catalogue GROUP BY prd_id`,
    200,
  );
  const countsRows = await ask(
    "journals, lines, trial balance, divergences",
    `SELECT 'journals' AS k, count(*) AS n FROM ${catalog()}.${schemaR2r()}.journal_entry
     UNION ALL SELECT 'journal_lines', count(*) FROM ${catalog()}.${schemaR2r()}.journal_entry_line
     UNION ALL SELECT 'trial_balance', count(*) FROM ${catalog()}.${schemaR2r()}.trial_balance
     UNION ALL SELECT 'gaap_diffs', count(*) FROM ${catalog()}.${schemaRegistry()}.arc_gaap_diff`,
    10,
  );

  const eventsByProduct: Record<string, number> = {};
  let eventsTotal: number | null = null;
  if (eventRows) {
    for (const row of eventRows) {
      const prd = String(row.prd ?? "").toUpperCase();
      const value = Number(row.n ?? 0);
      if (!prd || !Number.isFinite(value)) continue;
      eventsByProduct[prd] = value;
      eventsTotal = (eventsTotal ?? 0) + value;
    }
    if (eventsTotal !== null) byFigure.events = "live";
  }

  const readScalar = (key: string, figure: string) => {
    if (!countsRows) return null;
    const row = countsRows.find((entry) => String(entry.k) === key);
    const value = row ? scalar([row], "n") : null;
    if (value !== null) byFigure[figure] = "live";
    return value;
  };

  const facts: LiveFacts = {
    byFigure,
    readAt: new Date().toISOString(),
    catalog: `${catalog()}.${schemaRegistry()}`,
    eventsTotal,
    eventsByProduct,
    journals: readScalar("journals", "journals"),
    journalLines: readScalar("journal_lines", "journalLines"),
    trialBalance: readScalar("trial_balance", "trialBalance"),
    gaapDiffs: readScalar("gaap_diffs", "gaapDiffs"),
    statements,
    error: problems.length > 0 ? problems.join("; ") : null,
  };

  cache = { at: Date.now(), facts };
  return facts;
}
