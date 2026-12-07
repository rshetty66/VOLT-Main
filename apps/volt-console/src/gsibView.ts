/**
 * Pure view logic for the Lifecycle Explorer (the "flow & rails" screen over the
 * GSIB registry). Everything here is shaped by the /api/gsib/* payloads and kept
 * free of React and fetch, so the tests can pin the explorer's numbers, lanes and
 * labels without a DOM.
 */

export interface ExplorerProduct {
  prdId: string;
  productGroup: string;
  lineOfBusiness: string;
  events: number;
}

export interface ExplorerSummary {
  counts: {
    products: number;
    stages: number;
    events: number;
    archetypes: number;
    diffs: number;
    materialDiffs: number;
    transients: number;
    interProduct: number;
    drivers: number;
    fimNodes: number;
    fimDomains: number;
  };
  stages: Array<{ stgId: string; stage: string }>;
  products: ExplorerProduct[];
  warnings: string[];
}

export interface ExplorerStationEvent {
  evtId: string;
  transactionEvent: string;
  accountingEvent: string;
  arcId: string;
  klass: string;
  ifrsVsGaap: string;
  /** The diffs sheet's severity (Material / Minor / ""), joined on arcId server-side. */
  gaapSeverity?: string;
  differenceNote: string;
  primarySystem: string;
}

/** Divergence severity for display: the joined diffs severity when present, else the raw Yes/No column. */
export const gaapSeverityOf = (e: ExplorerStationEvent): string =>
  (e.gaapSeverity?.trim() || e.ifrsVsGaap?.trim() || "");

export interface ExplorerStation {
  stgId: string;
  stage: string;
  events: ExplorerStationEvent[];
}

export interface ExplorerRoute {
  prdId: string;
  product: string;
  productGroup: string;
  lineOfBusiness: string;
  totalEvents: number;
  stations: ExplorerStation[];
}

export interface ExplorerPipeline {
  runId: string;
  startedAt: string;
  finishedAt: string;
  catalog: string;
  schema: string;
  events: number;
  perStage: Record<string, number>;
  checks: Array<{ kind: string; name: string; passed: boolean; detail: string }>;
  passed: number;
  failed: string[];
}

/** The KPI ribbon's seven cells; every value comes from the registry summary, never hardcoded. */
export interface RibbonCell {
  label: string;
  value: number | string;
  accent?: boolean;
}

export function ribbonCells(summary: ExplorerSummary): RibbonCell[] {
  const c = summary.counts;
  return [
    { label: "Events", value: c.events },
    { label: "Product Lines", value: c.products },
    { label: "Accounting Archetypes", value: c.archetypes },
    { label: "Material GAAP Divergences", value: `${c.materialDiffs} / ${c.diffs}`, accent: true },
    { label: "TRN In-Flight Queues", value: c.transients },
    { label: "Cross-LOB Flows", value: c.interProduct },
    { label: "FP&A Drivers", value: c.drivers },
  ];
}

/** What data is associated with each stage of the selected product's route. */
export interface StageLane {
  stgId: string;
  stage: string;
  events: number;
  systems: string[];
  archetypes: number;
  materialDiffs: number;
}

export function stageLanes(route: ExplorerRoute): StageLane[] {
  return route.stations.map((station) => {
    const systems = new Set<string>();
    const archetypes = new Set<string>();
    let materialDiffs = 0;
    for (const e of station.events) {
      if (e.primarySystem.trim()) systems.add(e.primarySystem.trim());
      if (e.arcId.trim()) archetypes.add(e.arcId.trim());
      if (gaapSeverityOf(e).toLowerCase() === "material") materialDiffs += 1;
    }
    return {
      stgId: station.stgId,
      stage: station.stage,
      events: station.events.length,
      systems: [...systems],
      archetypes: archetypes.size,
      materialDiffs,
    };
  });
}

/** Follow-the-data: which events does one system of record fire, in route order. */
export function systemTrace(route: ExplorerRoute, system: string): string[] {
  const needle = system.trim().toLowerCase();
  if (!needle) return [];
  const hits: string[] = [];
  for (const station of route.stations) {
    for (const e of station.events) {
      if (e.primarySystem.trim().toLowerCase() === needle) hits.push(e.evtId);
    }
  }
  return hits;
}

/** The distinct lines of business in the product master, master order preserved. */
export function linesOfBusiness(products: ExplorerProduct[]): string[] {
  const seen = new Set<string>();
  for (const p of products) {
    if (p.lineOfBusiness.trim()) seen.add(p.lineOfBusiness.trim());
  }
  return [...seen];
}

export function filterByLob(products: ExplorerProduct[], lob: string | null): ExplorerProduct[];
export function filterByLob(products: ExplorerProduct[], lob: "lobs"): string[];
export function filterByLob(products: ExplorerProduct[], lob: string | null): ExplorerProduct[] | string[] {
  if (lob === "lobs") return linesOfBusiness(products);
  if (!lob) return products;
  return products.filter((p) => p.lineOfBusiness === lob);
}

/** Per-stage data health from the pipeline's published snapshot. */
export type StageHealth = "ok" | "stale" | "unknown";

export function pipelineHealth(
  route: ExplorerRoute,
  pipeline: ExplorerPipeline | undefined,
): Array<{ stgId: string; health: StageHealth }> {
  return route.stations.map((station) => {
    if (!pipeline) return { stgId: station.stgId, health: "unknown" as const };
    const rows = pipeline.perStage[station.stgId];
    return { stgId: station.stgId, health: (rows && rows > 0 ? "ok" : "stale") as StageHealth };
  });
}

/** The chip line under the ribbon: which pipeline run published the registry, and how fresh it is. */
export function freshnessLine(pipeline: ExplorerPipeline | undefined, now: string): string {
  if (!pipeline) return "Pipeline has not published yet";
  const finished = new Date(pipeline.finishedAt).getTime();
  const minutes = Math.max(0, Math.round((new Date(now).getTime() - finished) / 60_000));
  const age = minutes < 60 ? `${minutes}m ago` : `${Math.round(minutes / 60)}h ago`;
  return `Published by run ${pipeline.runId} - ${pipeline.passed} checks passed - ${age}`;
}
