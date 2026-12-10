import type { ReactElement } from "react";

/**
 * Shared FIM stage constants for the lineage trace, the 3D layer map and the operating model. The Workbench view that
 * drew these as a fixed pipeline was removed on 2026-12-10 (Rakesh: stages must not be hardcoded); the Banking >
 * FIM & lineage page now draws its stages from the Databricks lineage columns (shared/bankingEvents.ts).
 */
export type Overview = {
  generated: string;
  catalog: string;
  journals: { count: number; lines: number; outside_lineage: number };
  taxonomy: { fim_lines: number; fim_lines_in_use: number; rules: number };
  gates: { passed: number; total: number };
};

/** Source systems by what they do: vendor names stay off client screens. */
const SOURCE_NAMES: [RegExp, string][] = [
  [/temenos|core bank/i, "Core banking"],
  [/tsys|card/i, "Cards"],
  [/murex|markets|treasury/i, "Markets & treasury"],
  [/p2p|procure|payable/i, "Procure to pay"],
  [/period-end|close/i, "Period-end close"],
  [/adjust/i, "Manual adjustments"],
];
export function sourceLabel(src: string): string {
  return SOURCE_NAMES.find(([re]) => re.test(src))?.[1] ?? "Other source";
}

export type StageId = "src" | "land" | "fsdf" | "hub" | "gl" | "mis";
export interface Stage {
  id: StageId;
  title: string;
  verb: string;
  steps: string[];
  agent: string;
  layer: string;
  process: string;
  delivery: string;
}

/** The FIM pipeline, left to right, as the reference architecture draws it. */
export const STAGES: Stage[] = [
  { id: "src", title: "Source systems", verb: "Enter data", steps: [], agent: "Ingestion", layer: "Source", process: "Record to report (APQC 9.3)", delivery: "Sourced: transaction entry" },
  { id: "land", title: "Common data landing", verb: "Stage data", steps: ["Ingest", "Data staging", "Data cleansing", "Control totals", "Staging quality", "Load monitor"], agent: "Cleansing", layer: "Bronze", process: "Record to report (APQC 9.3)", delivery: "Shared service: automated cleansing" },
  { id: "fsdf", title: "Conformed data", verb: "Organize data on Databricks", steps: ["Data enrichment", "Data mapping", "Data quality", "Transformation", "Conformed dimensions", "Catalog lineage"], agent: "Enrichment", layer: "Silver", process: "Record to report (APQC 9.3)", delivery: "Shared service: data management" },
  { id: "hub", title: "Posting rules", verb: "Translate data", steps: ["CoA mapping", "Posting rules", "Event-based entries", "Validations", "Sub-ledger (thick CoA)", "Instrument adjustments"], agent: "Rules", layer: "Thick sub-ledger", process: "Record to report (APQC 9.3)", delivery: "Shared service: rules engine" },
  { id: "gl", title: "General ledger", verb: "Report data", steps: ["IFRS primary ledger", "US GAAP difference ledger", "Allocations & IC", "Close & consolidation", "Manual journals", "Top-side adjustments"], agent: "Reconcile", layer: "Thin GL", process: "Consolidation (APQC 9.10)", delivery: "Retained: sign-off and top-sides" },
  { id: "mis", title: "MIS & reporting", verb: "Analyze data", steps: ["Management reporting", "Statutory & regulatory", "Segment profitability", "Risk & treasury", "Variance pack", "Board deck"], agent: "Consolidation", layer: "Gold", process: "FP&A (APQC 9.1)", delivery: "Retained: commentary and board" },
];

/** What the snapshot says about each stage: one line per stage, all counted from the flows and the overview. */

export const STAGE_COLOR: Record<StageId, string> = { src: "#38bdf8", land: "#2dd4bf", fsdf: "#a78bfa", hub: "#f5c542", gl: "#fb923c", mis: "#4ade80" };

export const ICON: Record<StageId, ReactElement> = {
  src: <><ellipse cx="0" cy="-4" rx="6" ry="2.4" /><path d="M-6,-4 v8 a6,2.4 0 0 0 12,0 v-8" /></>,
  land: <path d="M-6,-5 h12 l-4.5,5 v5 l-3,-1.5 v-3.5z" />,
  fsdf: <><path d="M0,-6 l7,3.5 -7,3.5 -7,-3.5z" /><path d="M-7,1 l7,3.5 7,-3.5" /></>,
  hub: <><circle r="2.5" /><path d="M0,-6.5 v2.5 M0,6.5 v-2.5 M-6.5,0 h2.5 M6.5,0 h-2.5 M-4.6,-4.6 l1.8,1.8 M4.6,4.6 l-1.8,-1.8 M-4.6,4.6 l1.8,-1.8 M4.6,-4.6 l-1.8,1.8" /></>,
  gl: <path d="M0,-4 C-2,-5.5 -5,-5.5 -7,-4.5 v9 C-5,3.5 -2,3.5 0,5 C2,3.5 5,3.5 7,4.5 v-9 C5,-5.5 2,-5.5 0,-4 v9" />,
  mis: <path d="M-6,6 h12 M-4,6 v-5 M0,6 v-10 M4,6 v-7" />,
};
