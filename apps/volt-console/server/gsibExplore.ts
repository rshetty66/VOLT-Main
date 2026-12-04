/**
 * Read-side queries over the GSIB registry for the lifecycle explorer: the product route (stations
 * and their events), the station card (event + archetype + posting rule + GAAP divergence) and
 * search. Everything joins on the registry's own keys; nothing is invented here.
 */
import { GsibDiff, GsibEvent, GsibPostingRule, GsibRegistry, loadGsibRegistry } from "./gsib.js";

export interface GsibStationEvent {
  evtId: string;
  transactionEvent: string;
  accountingEvent: string;
  arcId: string;
  klass: string;
  ifrsVsGaap: string;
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
  const stations: GsibStation[] = registry.stages
    .filter((s) => byStage.has(s.stgId))
    .map((s) => ({
      stgId: s.stgId,
      stage: s.stage,
      events: (byStage.get(s.stgId) ?? []).map(toStationEvent),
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

function toStationEvent(e: GsibEvent): GsibStationEvent {
  return {
    evtId: e.evtId,
    transactionEvent: e.transactionEvent,
    accountingEvent: e.accountingEvent,
    arcId: e.arcId,
    klass: e.klass,
    ifrsVsGaap: e.ifrsVsGaap,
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

/** Case-insensitive search over events (name, accounting event, ids, refs) and products. */
export function searchRegistry(registry: GsibRegistry, q: string, limit = 30): Array<{ kind: "event"; label: string; evtId: string; prdId: string; stgId: string }> {
  const needle = q.trim().toLowerCase();
  if (!needle) return [];
  const hits = registry.events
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
  return hits;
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
