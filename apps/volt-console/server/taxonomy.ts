/**
 * The reconciliation and variance taxonomy, and the close calendar built from it.
 *
 * `knowledge/taxonomy/recon_variance.json` is a read of
 * `docs/business/GSIB_Master RECVARIANCE_INVENTORY_Taxonomy.xlsx` (321 reconciliations,
 * 135 variance analyses, 44 attestations, 116 processes, 23 sources). Each row is a
 * candidate agent configuration: what to compare, how, how often, who owns it, which
 * attestation it supports and on what basis.
 *
 * The close calendar is derived, not read: the workbook carries frequencies, not close
 * days. `closeStage` states the rule it applies and the payload marks the mapping
 * `proposed`, so nobody mistakes a proposal for the bank's actual calendar.
 *
 *   GET /api/taxonomy/recon-variance   counts, towers, categories, codes, close calendar
 *   GET /api/taxonomy/reconciliations  filtered reconciliation rows
 *   GET /api/taxonomy/variances        filtered variance rows
 *   GET /api/taxonomy/attestations     the certification cascade
 *   GET /api/taxonomy/sources          the regulatory sources
 */
import fs from "node:fs";
import path from "node:path";
import express from "express";
import { fileURLToPath } from "node:url";

const DATA_FILE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "knowledge/taxonomy/recon_variance.json",
);

export type ReconRow = {
  rec_id: string;
  tower_code: string;
  tower: string;
  l2_process: string;
  delivery_model: string;
  category: string;
  reconciliation: string;
  side_a_source: string;
  side_b_compared_to: string;
  match_grain_key: string;
  frequency: string;
  "1st_line_owner": string;
  reviewer_approver: string;
  requirement_driver: string;
  attestations_supported: string;
  basis: string;
  source_ids: string;
  agent_pattern: string;
  pattern_name: string;
  default_tolerance_approach: string;
  priority: string;
};

export type VarianceRow = {
  var_id: string;
  tower_code: string;
  tower: string;
  l2_process: string;
  variance_type: string;
  variance_analysis: string;
  compared_actual_vs: string;
  measures: string;
  dimensions: string;
  decomposition_method: string;
  frequency: string;
  audience: string;
  owner: string;
  requirement_driver: string;
  attestations_supported: string;
  basis: string;
  source_ids: string;
  agent_pattern: string;
  pattern_name: string;
  default_threshold_approach: string;
  inputs_data: string;
};

export type AttestationRow = {
  att_id: string;
  attestation_certification: string;
  cascade_level: string;
  signatory: string;
  recipient: string;
  frequency: string;
  what_is_attested: string;
  evidenced_by: string;
  requirement: string;
  basis: string;
  source_ids: string;
  agent_support: string;
  recons_citing: number;
  variances_citing: number;
};

export type TaxonomySnapshot = {
  generated: string;
  as_of: string;
  source: string;
  note: string;
  counts: {
    reconciliations: number;
    variances: number;
    attestations: number;
    processes: number;
    sources: number;
    categories: number;
    variance_types: number;
    towers: number;
  };
  towers: { code: string; reconciliations: number; variances: number; processes: number }[];
  categories: Record<string, number>;
  varianceTypes: Record<string, number>;
  patterns: Record<string, number>;
  processes: Array<Record<string, string | number>>;
  reconciliations: ReconRow[];
  variances: VarianceRow[];
  attestations: AttestationRow[];
  codes: Array<Record<string, string>>;
  sources: Array<Record<string, string>>;
  summary: Array<Record<string, string | number>>;
  warnings: string[];
};

let snapshot: TaxonomySnapshot | null = null;
let attempted = false;
let loadError = "";

function load(): TaxonomySnapshot | null {
  if (attempted) return snapshot;
  attempted = true;
  try {
    snapshot = JSON.parse(fs.readFileSync(DATA_FILE, "utf8")) as TaxonomySnapshot;
  } catch (failure) {
    loadError = (failure as Error).message;
    console.warn(
      `[taxonomy] not loaded (${loadError}). Run databricks/wireframes/build_taxonomy_snapshot.py to write ${DATA_FILE}.`,
    );
  }
  return snapshot;
}

export const taxonomySnapshot = (): TaxonomySnapshot | null => load();

/**
 * Which close day a reconciliation belongs to.
 *
 * The workbook carries a frequency and a nature, not a close day, so this is a rule over
 * its own fields: continuous controls are not on a close day at all (BD0), interfaces and
 * matching clear at BD1, balances and subledgers at BD2, intercompany and tax at BD3,
 * roll-forwards with the hard close at BD4, and returns and disclosures at BD6. The
 * payload says `proposed: true` so a reader never takes it for the bank's own calendar.
 */
export function closeStage(row: { category?: string; frequency?: string; tower_code?: string }): {
  stage: string;
  day: string;
  why: string;
} {
  const category = (row.category ?? "").toLowerCase();
  const frequency = (row.frequency ?? "").toLowerCase();

  if (/daily|weekly|per payment run|event-driven/.test(frequency)) {
    return { stage: "BD0", day: "Business day 0", why: "a continuous control: it runs before the close opens and is not tied to a close day" };
  }
  if (category.includes("interface") || category.includes("data completeness")) {
    return { stage: "BD1", day: "Business day 1", why: "interfaces and data completeness clear before anything downstream can be tied" };
  }
  if (category.includes("transaction matching") || category.includes("position")) {
    return { stage: "BD1", day: "Business day 1", why: "transaction and position matching closes with the subledger" };
  }
  if (category.includes("subledger") || category.includes("balance substantiation")) {
    return { stage: "BD2", day: "Business day 2", why: "balances and the subledger to GL tie out once the subledger is closed" };
  }
  if (category.includes("roll-forward") || category.includes("intercompany") || (row.tower_code ?? "") === "TAX") {
    return { stage: "BD3", day: "Business day 3", why: "roll-forwards, intercompany pairs and tax settle before consolidation" };
  }
  if (category.includes("recalculation") || category.includes("master data")) {
    return { stage: "BD2", day: "Business day 2", why: "recalculations and reference data must hold before the books close" };
  }
  if (category.includes("regulatory") || category.includes("report") || category.includes("disclosure")) {
    return { stage: "BD6", day: "Business day 6", why: "returns and disclosures tie out after consolidation" };
  }
  return { stage: "BD4", day: "Business day 4", why: "hard close: anything not cleared earlier is cleared here" };
}

/**
 * Which close day a variance analysis belongs to.
 *
 * A variance is read by someone, so the workbook's own `audience` places it: what the
 * board, an audit or disclosure committee, or a regulator reads comes after consolidation
 * (BD7), what the CFO, ALCO or treasury reads comes with it (BD5), and the rest is the
 * controller's own analysis at the hard close (BD4).
 */
export function varianceStage(row: { audience?: string; frequency?: string }): {
  stage: string;
  day: string;
  why: string;
} {
  const audience = (row.audience ?? "").toLowerCase();
  const frequency = (row.frequency ?? "").toLowerCase();

  if (/board|audit committee|disclosure committee|osfi|regulator|investor relations|supervisor/.test(audience)) {
    return { stage: "BD7", day: "Business day 7", why: "the disclosure and regulatory last mile: these analyses are read outside the group" };
  }
  if (/cfo|executive committee|alco|treasury|committee/.test(audience)) {
    return { stage: "BD5", day: "Business day 5", why: "group review after consolidation: the CFO, ALCO or a committee consumes it" };
  }
  if (/daily|weekly/.test(frequency)) {
    return { stage: "BD0", day: "Business day 0", why: "a continuous monitor: it runs before the close opens" };
  }
  return { stage: "BD4", day: "Business day 4", why: "controller and desk analysis, cleared with the books at the hard close" };
}

/** The short name of each close day, and what it is for. */
const STAGE_LABELS: Record<string, string> = {
  BD0: "Before close",
  BD1: "Subledger close",
  BD2: "Balances tie out",
  BD3: "Intercompany and tax",
  BD4: "Hard close",
  BD5: "Consolidation",
  BD6: "Returns and disclosures",
  BD7: "Board and regulator",
};

/** What each close day is for, stated once so the calendar columns explain themselves. */
const STAGE_NOTES: Record<string, string> = {
  BD0: "Continuous controls: they run before the close opens, not on a close day.",
  BD1: "Interfaces, transaction matching and positions: the subledger can close once these clear.",
  BD2: "Subledger to GL, balance substantiation, recalculation and reference data.",
  BD3: "Roll-forwards, intercompany pairs, eliminations and tax positions.",
  BD4: "Hard close: the controller's own analysis, and anything not cleared earlier.",
  BD5: "Consolidation and group review: what the CFO and ALCO read.",
  BD6: "Returns and disclosures: regulatory and external reporting ties out.",
  BD7: "The last mile: what the board, an audit or disclosure committee, or a regulator reads.",
};

/** The calendar: both inventories placed on the close days, with their priorities. */
export function closeCalendar(taxonomy: TaxonomySnapshot) {
  const stages = ["BD0", "BD1", "BD2", "BD3", "BD4", "BD5", "BD6", "BD7"];
  const buckets = new Map(
    stages.map((stage) => [
      stage,
      {
        stage,
        reconciliations: [] as Array<{ id: string; name: string; tower: string; priority: string; why: string }>,
        variances: [] as Array<{ id: string; name: string; tower: string; basis: string; why: string }>,
        p1: 0,
      },
    ]),
  );

  for (const row of taxonomy.reconciliations) {
    const { stage, why } = closeStage(row);
    const bucket = buckets.get(stage);
    if (!bucket) continue;
    bucket.reconciliations.push({ id: row.rec_id, name: row.reconciliation, tower: row.tower_code, priority: row.priority, why });
    if (row.priority === "P1") bucket.p1 += 1;
  }
  for (const row of taxonomy.variances) {
    const { stage, why } = varianceStage(row);
    const bucket = buckets.get(stage);
    if (!bucket) continue;
    bucket.variances.push({ id: row.var_id, name: row.variance_analysis, tower: row.tower_code, basis: row.basis, why });
  }

  return {
    proposed: true,
    rule: "Reconciliations are placed by category and frequency: continuous controls at BD0, interfaces and matching at BD1, balances at BD2, intercompany and tax at BD3, returns and disclosures at BD6. Variances are placed by the audience that reads them: the controller at BD4, the CFO and ALCO at BD5, the board and regulators at BD7.",
    stages: stages.map((stage) => {
      const bucket = buckets.get(stage)!;
      return {
        stage,
        day: STAGE_LABELS[stage],
        note: STAGE_NOTES[stage],
        reconciliations: bucket.reconciliations.length,
        variances: bucket.variances.length,
        p1: bucket.p1,
        examples: bucket.reconciliations.slice(0, 3),
        varianceExamples: bucket.variances.slice(0, 2),
      };
    }),
  };
}

/** The filters the inventory screens offer, derived from the rows themselves. */
export function taxonomyFacets(taxonomy: TaxonomySnapshot) {
  const unique = (values: string[]) => [...new Set(values.filter(Boolean))].sort();
  return {
    towers: unique(taxonomy.reconciliations.map((r) => r.tower_code)),
    categories: unique(taxonomy.reconciliations.map((r) => r.category)),
    priorities: unique(taxonomy.reconciliations.map((r) => r.priority)),
    patterns: unique(taxonomy.reconciliations.map((r) => r.agent_pattern)),
    varianceTypes: unique(taxonomy.variances.map((v) => v.variance_type)),
    bases: unique([...taxonomy.reconciliations.map((r) => r.basis), ...taxonomy.variances.map((v) => v.basis)]),
  };
}

const matches = (row: Record<string, unknown>, needle: string) =>
  needle.length === 0 ||
  Object.values(row).some((value) => String(value ?? "").toLowerCase().includes(needle));

export const taxonomyRouter = () => {
  const router = express.Router();

  const requireSnapshot = (_req: express.Request, res: express.Response, next: express.NextFunction) => {
    const data = load();
    if (!data) {
      res.status(503).json({
        error: "Taxonomy snapshot not built",
        detail: "Run databricks/wireframes/build_taxonomy_snapshot.py to write server/knowledge/taxonomy/recon_variance.json.",
        reason: loadError,
      });
      return;
    }
    next();
  };

  router.get("/recon-variance", requireSnapshot, (_req, res) => {
    const data = taxonomySnapshot()!;
    res.json({
      generated: data.generated,
      as_of: data.as_of,
      source: data.source,
      note: data.note,
      counts: data.counts,
      towers: data.towers,
      categories: data.categories,
      varianceTypes: data.varianceTypes,
      patterns: data.patterns,
      facets: taxonomyFacets(data),
      summary: data.summary,
      codes: data.codes,
      calendar: closeCalendar(data),
      warnings: data.warnings,
    });
  });

  router.get("/reconciliations", requireSnapshot, (req, res) => {
    const data = taxonomySnapshot()!;
    const tower = String(req.query.tower ?? "").trim().toUpperCase();
    const category = String(req.query.category ?? "");
    const priority = String(req.query.priority ?? "").toUpperCase();
    const q = String(req.query.q ?? "").trim().toLowerCase();
    const limit = Math.min(Number(req.query.limit ?? 200) || 200, 321);

    const rows = data.reconciliations.filter(
      (row) =>
        (!tower || row.tower_code.toUpperCase() === tower || row.tower.toUpperCase() === tower) &&
        (!category || row.category === category) &&
        (!priority || row.priority.toUpperCase() === priority) &&
        matches(row as unknown as Record<string, unknown>, q),
    );
    res.json({ total: rows.length, returned: Math.min(rows.length, limit), rows: rows.slice(0, limit) });
  });

  router.get("/variances", requireSnapshot, (req, res) => {
    const data = taxonomySnapshot()!;
    const tower = String(req.query.tower ?? "").toUpperCase();
    const type = String(req.query.type ?? "");
    const q = String(req.query.q ?? "").trim().toLowerCase();
    const limit = Math.min(Number(req.query.limit ?? 200) || 200, 135);

    const rows = data.variances.filter(
      (row) =>
        (!tower || row.tower_code.toUpperCase() === tower) &&
        (!type || row.variance_type === type) &&
        matches(row as unknown as Record<string, unknown>, q),
    );
    res.json({ total: rows.length, returned: Math.min(rows.length, limit), rows: rows.slice(0, limit) });
  });

  router.get("/attestations", requireSnapshot, (_req, res) => {
    const data = taxonomySnapshot()!;
    res.json({ total: data.attestations.length, rows: data.attestations });
  });

  router.get("/sources", requireSnapshot, (_req, res) => {
    const data = taxonomySnapshot()!;
    res.json({ total: data.sources.length, rows: data.sources });
  });

  return router;
};
