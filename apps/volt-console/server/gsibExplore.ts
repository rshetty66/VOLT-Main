/**
 * Read-side queries over the GSIB registry for the lifecycle explorer: the product route (stations
 * and their events), the station card (event + archetype + posting rule + GAAP divergence) and
 * search. Everything joins on the registry's own keys; nothing is invented here.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { GsibDiff, GsibEvent, GsibFim, GsibPostingRule, GsibRegistry, loadGsibRegistry } from "./gsib.js";

/** The wireframe build output the pipeline's publish step mirrors into (databricks/wireframes). */
export const WIREFRAME_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../databricks/wireframes");

/** One published pipeline run, exactly the JSON 20_run_pipeline.py's publish step writes. */
export interface GsibPipelineRun {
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

/** The latest published pipeline run, or undefined when the pipeline has not published yet. */
export function pipelineSnapshot(dir = WIREFRAME_DIR): GsibPipelineRun | undefined {
  const file = path.join(dir, "pipeline-run.json");
  if (!fs.existsSync(file)) return undefined;
  try {
    const run = JSON.parse(fs.readFileSync(file, "utf8")) as GsibPipelineRun;
    return run && run.runId && Array.isArray(run.checks) ? run : undefined;
  } catch {
    return undefined;
  }
}

export interface GsibStationEvent {
  evtId: string;
  transactionEvent: string;
  accountingEvent: string;
  arcId: string;
  klass: string;
  ifrsVsGaap: string;
  /** The diffs sheet's severity (Material / Minor / ""), joined on arcId: the event column itself only says Yes/No. */
  gaapSeverity: string;
  differenceNote: string;
  primarySystem: string;
}

export interface GsibStation {
  stgId: string;
  stage: string;
  events: GsibStationEvent[];
}

export interface GsibRoute {
  prdId: string;
  product: string;
  productGroup: string;
  lineOfBusiness: string;
  totalEvents: number;
  stations: GsibStation[];
}

export interface GsibStationCard {
  event: GsibEvent;
  archetype: GsibRegistry["archetypes"][number] | undefined;
  postingRule: GsibPostingRule | undefined;
  diff: GsibDiff | undefined;
}

/** The ordered route of one product: every lifecycle stage that has events for it, with its events. */
export function productRoute(registry: GsibRegistry, prdId: string): GsibRoute | undefined {
  const product = registry.products.find((p) => p.prdId === prdId);
  if (!product) return undefined;
  const byStage = new Map<string, GsibEvent[]>();
  for (const e of registry.events) {
    if (e.prdId !== prdId) continue;
    const list = byStage.get(e.stgId) ?? [];
    list.push(e);
    byStage.set(e.stgId, list);
  }
  const severityByArc = new Map(registry.diffs.map((d) => [d.arcId, d.severity ?? ""]));
  const stations: GsibStation[] = registry.stages
    .filter((s) => byStage.has(s.stgId))
    .map((s) => ({
      stgId: s.stgId,
      stage: s.stage,
      events: (byStage.get(s.stgId) ?? []).map((e) => toStationEvent(e, severityByArc.get(e.arcId) ?? "")),
    }));
  return {
    prdId: product.prdId,
    product: product.productGroup,
    productGroup: product.productGroup,
    lineOfBusiness: product.lineOfBusiness,
    totalEvents: byStage.size ? [...byStage.values()].reduce((n, list) => n + list.length, 0) : 0,
    stations,
  };
}

function toStationEvent(e: GsibEvent, severity: string): GsibStationEvent {
  return {
    evtId: e.evtId,
    transactionEvent: e.transactionEvent,
    accountingEvent: e.accountingEvent,
    arcId: e.arcId,
    klass: e.klass,
    ifrsVsGaap: e.ifrsVsGaap,
    gaapSeverity: severity,
    differenceNote: e.differenceNote,
    primarySystem: e.primarySystem,
  };
}

/** The station card for one event: the event, its archetype, its Dr/Cr posting rule and its divergence. */
export function stationCard(registry: GsibRegistry, evtId: string): GsibStationCard | undefined {
  const event = registry.events.find((e) => e.evtId === evtId);
  if (!event) return undefined;
  const archetype = registry.archetypes.find((a) => a.arcId === event.arcId && a.accountingEvent === event.accountingEvent)
    ?? registry.archetypes.find((a) => a.arcId === event.arcId);
  const postingRule = registry.postingRules.find((p) => p.arcId === event.arcId);
  const diff = registry.diffs.find((d) => d.arcId === event.arcId);
  return { event, archetype, postingRule, diff };
}

/** Case-insensitive search over events (name, accounting event, ids, refs), products and FIM nodes. */
export type GsibSearchHit =
  | { kind: "event"; label: string; evtId: string; prdId: string; stgId: string }
  | { kind: "fim"; label: string; fprId: string };

export function searchRegistry(registry: GsibRegistry, q: string, limit = 30): GsibSearchHit[] {
  const needle = q.trim().toLowerCase();
  if (!needle) return [];
  const hits: GsibSearchHit[] = registry.events
    .filter((e) =>
      e.transactionEvent.toLowerCase().includes(needle)
      || e.accountingEvent.toLowerCase().includes(needle)
      || e.evtId.toLowerCase() === needle
      || e.arcId.toLowerCase().includes(needle)
      || e.ifrsRef.toLowerCase().includes(needle)
      || e.usGaapRef.toLowerCase().includes(needle)
      || e.regReports.toLowerCase().includes(needle))
    .slice(0, limit)
    .map((e) => ({ kind: "event" as const, label: e.transactionEvent, evtId: e.evtId, prdId: e.prdId, stgId: e.stgId }));
  const fimHits: GsibSearchHit[] = registry.fim
    .filter((f) =>
      f.fprId.toLowerCase() === needle
      || f.fprId.toLowerCase().includes(needle)
      || f.taxonomy.some((lvl) => lvl.toLowerCase().includes(needle))
      || f.treatment.toLowerCase().includes(needle)
      || f.reference.toLowerCase().includes(needle))
    .slice(0, limit)
    .map((f) => ({ kind: "fim" as const, label: fimLabel(f), fprId: f.fprId }));
  return [...hits, ...fimHits].slice(0, limit);
}

/** The FIM node's display label: the deepest populated taxonomy level. */
export function fimLabel(f: GsibFim): string {
  for (let i = f.taxonomy.length - 1; i >= 0; i--) if (f.taxonomy[i]) return f.taxonomy[i];
  return f.fprId;
}

/** One FIM node as the console sees it: taxonomy path, treatment, references, control and its events' count. */
export interface GsibFimNode {
  fprId: string;
  l3Id: string;
  taxonomy: readonly string[];
  arcId: string;
  treatment: string;
  reference: string;
  keyControl: string;
  consumption: GsibFim["consumption"];
  events: number;
}

/** The whole finance information model, grouped by its L1 domain, L1 order following the sheet. */
export function fimCatalogue(registry: GsibRegistry): {
  counts: { nodes: number; domains: number; transactionDerived: number };
  domains: Array<{ domain: string; nodes: GsibFimNode[] }>;
} {
  const eventCount = new Map<string, number>();
  for (const e of registry.events) eventCount.set(e.fprId, (eventCount.get(e.fprId) ?? 0) + 1);
  const domains = new Map<string, GsibFimNode[]>();
  for (const f of registry.fim) {
    const domain = f.taxonomy[0] || f.fprId;
    const list = domains.get(domain) ?? [];
    list.push(toFimNode(f, eventCount.get(f.fprId) ?? 0));
    domains.set(domain, list);
  }
  return {
    counts: {
      nodes: registry.fim.length,
      domains: domains.size,
      transactionDerived: registry.fim.filter((f) => f.arcId).length,
    },
    domains: [...domains].map(([domain, nodes]) => ({ domain, nodes })),
  };
}

function toFimNode(f: GsibFim, events: number): GsibFimNode {
  return {
    fprId: f.fprId,
    l3Id: f.l3Id,
    taxonomy: f.taxonomy,
    arcId: f.arcId,
    treatment: f.treatment,
    reference: f.reference,
    keyControl: f.keyControl,
    consumption: f.consumption,
    events,
  };
}

/** One FIM node's detail: the node, its posting rule and GAAP divergence, and every event mapped to it. */
export function fimNode(registry: GsibRegistry, fprId: string): {
  node: GsibFimNode;
  postingRule: GsibPostingRule | undefined;
  diff: GsibDiff | undefined;
  events: Array<{ evtId: string; prdId: string; stgId: string; accountingEvent: string; arcId: string; klass: string }>;
} | undefined {
  const fim = registry.fim.find((f) => f.fprId === fprId);
  if (!fim) return undefined;
  const eventCount = registry.events.filter((e) => e.fprId === fprId).length;
  return {
    node: toFimNode(fim, eventCount),
    postingRule: fim.arcId ? registry.postingRules.find((p) => p.arcId === fim.arcId) : undefined,
    diff: fim.arcId ? registry.diffs.find((d) => d.arcId === fim.arcId) : undefined,
    events: registry.events
      .filter((e) => e.fprId === fprId)
      .map((e) => ({ evtId: e.evtId, prdId: e.prdId, stgId: e.stgId, accountingEvent: e.accountingEvent, arcId: e.arcId, klass: e.klass })),
  };
}

/** The summary the explorer's header needs: counts, stages and products in one payload. */
export function registrySummary(registry: GsibRegistry) {
  return {
    counts: {
      products: registry.products.length,
      stages: registry.stages.length,
      events: registry.events.length,
      archetypes: registry.archetypes.length,
      diffs: registry.diffs.length,
      materialDiffs: registry.diffs.filter((d) => d.severity.toLowerCase() === "material").length,
      transients: registry.transients.length,
      interProduct: registry.interProduct.length,
      drivers: registry.drivers.length,
      fimNodes: registry.fim.length,
      fimDomains: new Set(registry.fim.map((f) => f.taxonomy[0] || f.fprId)).size,
    },
    stages: registry.stages,
    products: registry.products.map((p) => ({ prdId: p.prdId, productGroup: p.productGroup, lineOfBusiness: p.lineOfBusiness, events: p.events })),
    warnings: registry.warnings,
  };
}

/** Singleton access for the API routes. */
export function gsibExplorer(): GsibRegistry {
  return loadGsibRegistry();
}
