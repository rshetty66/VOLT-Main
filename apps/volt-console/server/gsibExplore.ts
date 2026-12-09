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

/**
 * One chip inside a layer band: a value the selected product's events actually carry,
 * how many carry it, and which events do, so a click can filter the orchestration
 * without asking the server again.
 */
export interface ArchChip {
  key: string;
  label: string;
  detail: string;
  events: number;
  evtIds: string[];
}

export interface ArchBand {
  bandId: "source" | "contract" | "engine" | "ledger" | "consume";
  name: string;
  note: string;
  chips: ArchChip[];
}

/** The banking reference architecture, read once per product from the registry's own columns. */
export interface GsibArchitecture {
  prdId: string;
  product: string;
  productGroup: string;
  lineOfBusiness: string;
  totalEvents: number;
  bands: ArchBand[];
}

/** The klass code's meaning, for the ledger band. The codes are the workbook's own. */
const KLASS_LABEL: Record<string, string> = {
  "BS-A": "Balance sheet asset",
  "BS-L": "Balance sheet liability",
  PL: "Profit & loss",
  OCI: "Other comprehensive income",
  EQ: "Equity",
  OBS: "Off balance sheet",
  MEMO: "Memorandum",
  NONE: "No journal, status event",
};

const CONSUMPTION_LABEL: Array<[keyof GsibRegistry["fim"][number]["consumption"], string]> = [
  ["gl", "General ledger"],
  ["consol", "Consolidation"],
  ["stat", "Statutory"],
  ["mgt", "Management"],
  ["reg", "Regulatory"],
  ["fpa", "FP&A"],
  ["analytics", "Analytics"],
  ["ops", "Operations"],
];

/** Buckets events by one column of theirs, keeping the events behind each bucket. */
function bucket(
  events: readonly GsibEvent[],
  keyOf: (e: GsibEvent) => { key: string; label: string; detail: string } | undefined,
): ArchChip[] {
  const chips = new Map<string, ArchChip>();
  for (const e of events) {
    const hit = keyOf(e);
    if (!hit) continue;
    const chip = chips.get(hit.key) ?? { key: hit.key, label: hit.label, detail: hit.detail, events: 0, evtIds: [] };
    chip.events += 1;
    chip.evtIds.push(e.evtId);
    if (!chip.detail && hit.detail) chip.detail = hit.detail;
    chips.set(hit.key, chip);
  }
  return [...chips.values()].sort((a, b) => b.events - a.events || a.label.localeCompare(b.label));
}

/**
 * The five architecture bands for one product.
 *
 * Every chip is a value the product's own events carry (their primary system, their
 * process area, their accounting archetype, their balance-sheet class, their
 * downstream consumers), so the layer picture and the orchestration underneath it
 * cannot disagree. A band with no chips says so rather than showing a plausible
 * placeholder.
 */
export function productArchitecture(registry: GsibRegistry, prdId: string): GsibArchitecture | undefined {
  const product = registry.products.find((p) => p.prdId === prdId);
  if (!product) return undefined;
  const events = registry.events.filter((e) => e.prdId === prdId);

  const sources = bucket(events, (e) => ({
    key: e.primarySystem.trim() || "unassigned",
    label: e.primarySystem.trim() || "No primary system",
    detail: [e.temenos, e.tsys, e.murex, e.sap].find((v) => v && v.toLowerCase() !== "n/a") ?? "",
  }));

  const contracts = bucket(events, (e) => ({
    key: e.taxonomy[0] || "unclassified",
    label: e.taxonomy[0] || "Unclassified",
    detail: e.taxonomy[1] || "",
  }));

  const engine = bucket(events, (e) => ({
    key: e.arcId || "no-rule",
    label: e.arcId || "No rule",
    detail: e.accountingEvent,
  }));

  const ledger = bucket(events, (e) => ({
    key: e.klass || "NONE",
    label: e.klass || "NONE",
    detail: KLASS_LABEL[e.klass] ?? "",
  }));

  // Consumers are many-to-one (one event feeds several books), so they cannot go through
  // bucket(): every flag the event raises gets the event.
  const consumerChips = new Map<string, ArchChip>();
  for (const e of events) {
    for (const [flag, label] of CONSUMPTION_LABEL) {
      if (!e.consumption[flag]) continue;
      const chip = consumerChips.get(flag) ?? { key: flag, label, detail: "", events: 0, evtIds: [] };
      chip.events += 1;
      chip.evtIds.push(e.evtId);
      if (flag === "reg" && e.regReports.trim() && !chip.detail) chip.detail = e.regReports.trim();
      consumerChips.set(flag, chip);
    }
  }

  const bands: ArchBand[] = [
    { bandId: "source", name: "Source systems", note: "the system of record each event is captured in", chips: sources },
    { bandId: "contract", name: "Landing & contracts", note: "the process area each contract is typed into", chips: contracts },
    { bandId: "engine", name: "Accounting engine", note: "the archetype and rule that derive the journal", chips: engine },
    { bandId: "ledger", name: "Ledger & measurement", note: "the balance-sheet class the journal lands in", chips: ledger },
    {
      bandId: "consume",
      name: "Consumption",
      note: "the books and reports that read the posted journal",
      chips: [...consumerChips.values()].sort((a, b) => b.events - a.events || a.label.localeCompare(b.label)),
    },
  ];

  return {
    prdId: product.prdId,
    product: product.productGroup,
    productGroup: product.productGroup,
    lineOfBusiness: product.lineOfBusiness,
    totalEvents: events.length,
    bands,
  };
}

/** Singleton access for the API routes. */
export function gsibExplorer(): GsibRegistry {
  return loadGsibRegistry();
}

/**
 * The standards basis for one code, read from the registry rather than fetched from a setter.
 *
 * The screen used to hand the reader an outbound link to the IFRS Foundation or the FASB
 * codification. That is a link to someone else's page, not to this book: it cannot say which of
 * *these* events cite the standard, which FIM lines carry it, or how this registry rates the
 * divergence. So the same click now reads the two files the registry is built from — the FIM's
 * references and the IFRS-vs-US-GAAP difference table — and nothing leaves the app.
 *
 *   code  "IFRS 9" | "IAS 36" | "ASC 860" | "policy"
 *         a standard matches FIM references and difference entries by word boundary, so IFRS 9
 *         never picks up IFRS 95; "policy" is the divergence register itself.
 */
export interface StandardsRecord {
  code: string;
  /** FIM lines whose reference names this code, with the treatment the line carries. */
  lines: { fprId: string; l3Id: string; taxonomy: string[]; reference: string; treatment: string }[];
  /** Differences the registry records under this code, or all of them for the policy view. */
  differences: { arcId: string; accountingEvent: string; difference: string; severity: string; ifrsEntry: string; usGaapEntry: string }[];
  /** Severity counts, so a divergence is rated rather than asserted. */
  severity: Record<string, number>;
  /** What the registry holds, in one sentence, and where it came from. */
  summary: string;
  sources: { file: string; rows: number; role: string }[];
}

/**
 * Matching a reference to the lines that carry it.
 *
 * An event cites a paragraph — "IFRS 9 3.3", "ASC 310-10", "15" — while the FIM's reference column
 * names the standard — "IFRS 9", "ASC 310". Comparing the two literally misses every time, so both
 * sides are normalised to letters and digits and, when the exact paragraph finds nothing, the
 * standard family is tried: the framework plus its first number. Nothing is guessed beyond that
 * mapping, and the summary says which of the two matched.
 */
const normalise = (value: string): string => value.toUpperCase().replace(/[^A-Z0-9]/g, "");

const familyOf = (code: string): string | null => {
  const match = code.toUpperCase().match(/^(IFRS|IAS|ASC)\s*([0-9]+)/);
  return match ? normalise(`${match[1]}${match[2]}`) : null;
};

export function standardsRecord(registry: GsibRegistry, rawCode: string): StandardsRecord | undefined {
  const code = rawCode.trim();
  if (!code) return undefined;
  const policy = /^policy$/i.test(code);
  const exact = normalise(code);
  const family = familyOf(code);
  const cites = (text: string): boolean => {
    const haystack = normalise(text);
    if (!haystack) return false;
    if (exact && haystack.includes(exact)) return true;
    return Boolean(family && haystack.includes(family));
  };

  const lines = registry.fim
    .filter((row) => cites(row.reference || ""))
    .map((row) => ({
      fprId: row.fprId,
      l3Id: row.l3Id,
      taxonomy: row.taxonomy,
      reference: row.reference,
      treatment: row.treatment,
    }));

  const differences = registry.diffs
    .filter((row) => policy || cites(`${row.difference} ${row.ifrsEntry} ${row.usGaapEntry}`))
    .map((row) => ({
      arcId: row.arcId,
      accountingEvent: row.accountingEvent,
      difference: row.difference,
      severity: row.severity,
      ifrsEntry: row.ifrsEntry,
      usGaapEntry: row.usGaapEntry,
    }));

  if (!policy && lines.length === 0 && differences.length === 0) return undefined;

  const severity: Record<string, number> = {};
  for (const row of differences) {
    const key = (row.severity || "not rated").toLowerCase();
    severity[key] = (severity[key] ?? 0) + 1;
  }

  const exactHit = !policy && registry.fim.some((row) => normalise(row.reference || "").includes(exact));
  const summary = policy
    ? `The registry rates ${registry.diffs.length} IFRS-vs-US-GAAP differences across ${new Set(registry.diffs.map((row) => row.arcId)).size} archetypes: ${
        Object.entries(severity).map(([key, count]) => `${count} ${key}`).join(", ") || "none rated"
      }. This register is the policy basis: where the two frameworks part, the entry the book posts and the rating of that divergence.`
    : `${lines.length} FIM ${lines.length === 1 ? "line cites" : "lines cite"} ${code}, and the registry records ${differences.length} ${
        differences.length === 1 ? "difference" : "differences"
      } against the other framework${differences.length > 0 ? ` (${Object.entries(severity).map(([key, count]) => `${count} ${key}`).join(", ")})` : ""}. ${
        exactHit ? "The FIM carries this reference exactly." : `The FIM names the standard rather than this paragraph, so the lines shown are those under ${family ?? code}.`
      } The reference text is the registry's, not a paraphrase.`;

  return {
    code: policy ? "policy" : code.toUpperCase(),
    lines,
    differences,
    severity,
    summary,
    sources: [
      { file: "30_Finance_Taxonomy_L1_L6.csv", rows: registry.fim.length, role: "the FIM's IFRS / US GAAP / Reg reference column" },
      { file: "29_IFRS_vs_US_GAAP_Diffs.csv", rows: registry.diffs.length, role: "the divergence register, by archetype and severity" },
    ],
  };
}
