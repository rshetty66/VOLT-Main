/**
 * The shape of GET /api/gsib/products/:id/view, as the screen reads it.
 *
 * Narrowed to what the tabs use, so a field the screen never shows cannot quietly become load-bearing.
 * Every figure that has a portfolio counterpart travels beside it, which is what makes "36 of 394" one
 * value rather than two numbers a component could pair up wrongly.
 */

export type ProductStatus = "Posted" | "Sample" | "Design only";
export type EvidenceKind = "verified" | "defined" | "gap";

export type Pair = { product: number; global: number };

export interface ViewEvent {
  evtId: string;
  business: string;
  accounting: string;
  stageId: string;
  stage: string;
  archetype: string;
  klass: string;
  klassLabel: string;
  dr: string;
  cr: string;
  drName: string;
  crName: string;
  primarySystem: string;
  initiator: string;
  fim: { fprId: string; l1: string; l2: string; l3: string; l4: string; l5: string; l6: string };
  consumers: string[];
  bookable: boolean;
  evidence: EvidenceKind;
  evidenceWhy: string;
  ifrs: { entry: string; ref: string };
  usGaap: { entry: string; ref: string };
  divergence: string;
  regReports: string;
}

export interface LayerChip {
  key: string;
  label: string;
  detail: string;
  events: number;
  globalEvents: number;
  evtIds: string[];
}

export interface LayerBand {
  bandId: "source" | "contract" | "engine" | "ledger" | "consume";
  name: string;
  note: string;
  chips: LayerChip[];
}

export interface ProductView {
  scope: { kind: "product" | "all"; actor: string; role: string; lobs: string[]; withheldProducts: number };
  product: { prdId: string; group: string; lob: string; label: string } | null;
  status: {
    value: ProductStatus;
    why: string;
    definitions: { value: ProductStatus; means: string }[];
    bookable: number;
    catalogued: number;
    bookableNote: string | null;
  } | null;
  statusSummary: { value: ProductStatus; products: number; definitions: string }[];
  products: { prdId: string; group: string; lob: string; events: number; status: ProductStatus }[];
  counts: {
    events: Pair;
    bookable: Pair;
    stages: Pair;
    products: Pair;
    accounts: Pair;
    fimLines: Pair;
    journals: Pair;
  };
  stages: { stgId: string; stage: string; events: number; globalEvents: number }[];
  events: ViewEvent[];
  layers: LayerBand[];
  evidence: { verified: number; defined: number; gap: number; total: number };
  consumers: { key: string; label: string; events: number; globalEvents: number }[];
  fim: {
    byL1: { l1: string; covered: number; uncovered: number; total: number }[];
    lines: { fprId: string; l1: string; treatment: string; reference: string; events: number; inUse: boolean }[];
    counts: { total: number; inUse: number; globalTotal: number; globalInUse: number };
  };
  accounts: {
    from: "journal lines" | "event accounts";
    note: string;
    rows: { account: string; name: string; value: number; unit: "lines" | "events" }[];
    synthetic: boolean;
  };
  book: { origin: "sample" | "posted" | "none"; journals: number; lines: number; balanced: boolean | null; note: string } | null;
  coverage: { instruments: number; journals: number; accounts: number; fimLines: number; status: string; note: string; sources: string } | null;
  provenance: {
    snapshot: string;
    source: string;
    liveError: string | null;
    outsideFim: number;
    /** Present when a warehouse is configured: which figures came from it, and when it was read. */
    live?: {
      readAt: string;
      catalog: string;
      error: string | null;
      byFigure: Record<string, "live" | "snapshot">;
      statements: { what: string; sql: string; rows: number; ms: number }[];
    } | null;
  };
  dashboards: {
    breaks: {
      grain: string;
      byAge: { bucket: string; count: number; value: number }[];
      byCloseDay: { stage: string; count: number; value: number }[];
      towers: { tower: string; quarters: { period: string; breakRate: number; breakValue: number; compared: number }[] }[];
      bubble: { tower: string; compared: number; breakRateBp: number; breaks: number }[];
      openValue: number;
      openCount: number;
    };
    gates: {
      passed: number;
      failed: number;
      enumerated: number;
      total: number;
      groups: { group: string; passed: number; failed: number; gates: { gate: string; status: string; detail: string }[] }[];
      note: string;
    };
    calendar: {
      rule: string;
      stages: { stage: string; day: string; reconciliations: number; variances: number; p1: number }[];
      configured: boolean;
    } | null;
    queue: {
      rule: string;
      total: number;
      byState: { state: string; count: number; exposure: number }[];
      byAge: { bucket: string; count: number; exposure: number }[];
      byRoutedTo: { role: string; count: number; exposure: number }[];
      items: {
        id: string;
        object: string;
        amount: number;
        ageDays: number;
        state: string;
        routedTo: string;
        reason: string;
        classification: string;
      }[];
      grain: string;
    };
  };
  missing: string[];
  sources: { file: string; what: string }[];
  generated: string;
}

/** The ten tabs, in the order work flows, plus the platform shelf at the bottom. */
export const TABS = [
  { id: "overview", label: "Overview", hint: "the five layers, and what this product posts" },
  { id: "business", label: "Business events", hint: "the transaction events a product triggers" },
  { id: "accounting", label: "Accounting events", hint: "the accounting event, rule and class per business event" },
  { id: "flows", label: "Architecture flows", hint: "the process view, the bands, the agentic platform and the lifecycle" },
  { id: "orchestration", label: "Orchestration", hint: "the ten lifecycle stages, left to right" },
  { id: "fim", label: "FIM", hint: "coverage of the finance information model" },
  { id: "lineage", label: "Lineage", hint: "source to consumer for one event" },
  { id: "process", label: "Process flows", hint: "subledger processes and the close" },
  { id: "drilldown", label: "Drilldown", hint: "every row behind a figure, ten at a time" },
  { id: "datasets", label: "Datasets", hint: "what this screen reads: Databricks catalogs, or the committed snapshot" },
  { id: "dashboards", label: "Dashboards", hint: "breaks, gates and the queue" },
  { id: "governance", label: "Governance", hint: "evidence, the register and the trail" },
] as const;

export type TabId = (typeof TABS)[number]["id"] | "platform";

export const money = (value: number | null | undefined): string => {
  if (value === null || value === undefined) return "—";
  if (Math.abs(value) >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}bn`;
  if (Math.abs(value) >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}m`;
  if (Math.abs(value) >= 1_000) return `$${Math.round(value / 1_000)}k`;
  return `$${Math.round(value).toLocaleString()}`;
};

export const num = (value: number | null | undefined): string =>
  value === null || value === undefined ? "—" : value.toLocaleString("en-US");

/** "36 of 394" — the product figure and the portfolio figure, always as one string. */
export const ofGlobal = (pair: Pair | undefined): string =>
  pair ? `${num(pair.product)} of ${num(pair.global)}` : "—";

export const sharePct = (pair: Pair | undefined): number | null => {
  if (!pair || pair.global === 0) return null;
  return Math.round((pair.product / pair.global) * 1000) / 10;
};

export const STATUS_TONE: Record<ProductStatus, "ok" | "warn" | "muted"> = {
  Posted: "ok",
  Sample: "warn",
  "Design only": "muted",
};
