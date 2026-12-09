/**
 * The reference architecture, as the four figures in the source pack present it.
 *
 * Transcribed, not invented: the process view carries its thirteen steps with their day columns and
 * APQC PCF references; the technology and mortgage views carry six bands each, their boxes and the
 * payload of every hand-off; the agentic views carry the agents and the controls around them; the
 * lifecycle carries its six stages and the change pressure on each. Where a flow names something the
 * registry can count — the engine, the ledger, the consumers — the screen overlays this
 * application's figures on it, and says "reference only" where it cannot.
 *
 * Sources: VOLT Ask pack, "Future state — process view and taxonomy" and "business architecture,
 * technology architecture, product lifecycle, finance information model", and the Databricks banking
 * reference architecture.
 */

export interface ProcessStep {
  n: number;
  name: string;
  lane: LaneId;
  day: "D-2" | "D-1" | "D0" | "D+1" | "D+2" | "D+3";
  owner: string;
  tech: string;
  pcf?: string;
  marker?: string;
}

export type LaneId = "sources" | "hub" | "engine" | "gl" | "reporting";

export const LANES: { id: LaneId; name: string; countsFrom?: "sources" | "engine" | "journals" | "consumers" }[] = [
  { id: "sources", name: "Source systems", countsFrom: "sources" },
  { id: "hub", name: "Databricks accounting hub" },
  { id: "engine", name: "Accounting engine (buy)", countsFrom: "engine" },
  { id: "gl", name: "ERP general ledger", countsFrom: "journals" },
  { id: "reporting", name: "Group reporting and controls", countsFrom: "consumers" },
];

export const PROCESS_STEPS: ProcessStep[] = [
  { n: 1, name: "Land source events", lane: "sources", day: "D-2", owner: "Hub", tech: "Lakeflow ingestion", marker: "Automated" },
  { n: 2, name: "Stage and conform", lane: "hub", day: "D-2", owner: "Databricks", tech: "Delta Lake Bronze/Silver + Unity Catalog", marker: "New" },
  { n: 3, name: "Derive accounting events", lane: "engine", day: "D-1", owner: "Accounting engine", tech: "Packaged subledger" },
  { n: 4, name: "Post journals to GL", lane: "gl", day: "D-1", owner: "ERP GL", tech: "ERP GL (thin)", pcf: "PCF 9.3.2.2" },
  { n: 5, name: "Subledger-to-GL recon", lane: "hub", day: "D0", owner: "Databricks", tech: "Hub auto-match workbench", pcf: "PCF 9.3.2.6" },
  { n: 6, name: "Run allocations", lane: "engine", day: "D0", owner: "Accounting engine", tech: "Engine allocation rules", pcf: "PCF 9.3.2.3" },
  { n: 7, name: "Intercompany and netting", lane: "engine", day: "D0", owner: "Accounting engine", tech: "Engine + hub", pcf: "PCF 9.3.2.5" },
  { n: 8, name: "Period-end adjustments", lane: "gl", day: "D0", owner: "ERP GL + engine", tech: "ERP GL + engine", pcf: "PCF 9.3.2.4" },
  { n: 9, name: "Prepare trial balance", lane: "gl", day: "D+1", owner: "ERP GL", tech: "ERP GL", pcf: "PCF 9.3.2.8" },
  { n: 10, name: "Consolidate and eliminate", lane: "reporting", day: "D+1", owner: "Group finance", tech: "Close and consolidation", pcf: "PCF 9.3.2.7" },
  { n: 11, name: "SOX and JE monitoring", lane: "reporting", day: "D+1", owner: "Controls", tech: "Control plane", pcf: "PCF 9.8.2" },
  { n: 12, name: "Statutory and regulatory reports", lane: "reporting", day: "D+2", owner: "Group finance", tech: "Certified returns", pcf: "PCF 9.3.4.7" },
  { n: 13, name: "Variance and management pack", lane: "reporting", day: "D+3", owner: "FP&A", tech: "AI/BI on Metric Views", pcf: "PCF 9.1.2.5" },
];

export const PROCESS_CAPTION =
  "The hub lands, conforms and reconciles; the bought engine derives and posts; the ERP GL stays thin; group reporting sits on the output. Close in five days, with a control at every hand-off.";

export interface Band {
  name: string;
  boxes: string[];
}

export interface FlowFigure {
  id: string;
  title: string;
  caption: string;
  bands: Band[];
  payloads?: string[];
  legend?: string[];
}

export const FIGURES: FlowFigure[] = [
  {
    id: "technology",
    title: "Technology reference architecture: Databricks hub plus bought engine",
    caption:
      "Capability split: Databricks owns provisioning, quality and lineage; the bought engine owns rules, measurement and the audit trail; the ERP GL stays thin.",
    bands: [
      { name: "Product and customer operations", boxes: ["Core lending and deposits", "Cards and payments", "Digital channels"] },
      { name: "Data provisioning and quality", boxes: ["Governed lakehouse landing (medallion)", "Unity Catalog governance, lineage, audit", "Data quality and source-to-hub reconciliation"] },
      { name: "Accounting rules and subledger", boxes: ["Regulatory subledger (IFRS 9/16/17 measurement)", "Accounting rules engine", "Instrument-level detailed balances"] },
      { name: "General ledger and close", boxes: ["ERP GL (thin, system of record)", "Close and consolidation with period locks", "Immutable posting audit trail"] },
      { name: "Performance, risk and capital", boxes: ["ECL and stress engines", "Treasury and ALM", "Capital and regulatory analytics"] },
      { name: "Reporting and disclosure", boxes: ["Certified regulatory returns", "AI/BI management reporting on Metric Views", "Published Data Products"] },
    ],
    payloads: ["transactions", "conformed data", "journals", "balances", "lineage and audit"],
    legend: ["New", "Kept", "Data flow"],
  },
  {
    id: "mortgage",
    title: "Residential mortgage: where finance changes when the hub and engine replace spreadsheet accounting",
    caption:
      "Enter, stage, organise, translate, report, analyse, with a control at every hand-off: sources land once, the bought engine translates to balanced journals.",
    bands: [
      { name: "Source systems", boxes: ["Core Banking System", "Cards and Payments", "Digital Banking Platform", "Custom landing zone (FRDP-type)"] },
      { name: "Provisioning and data quality", boxes: ["Delta Lake Bronze/Silver via Lakeflow", "Unity Catalog", "Data quality and recon workbench"] },
      { name: "Accounting rules engine and detailed balances", boxes: ["Packaged subledger (SAP Fioneer FSDM/FPSL or Oracle)", "Databricks rules for non-regulated events", "Instrument-level balances (Lakebase)"] },
      { name: "General ledger and close", boxes: ["ERP GL (thin)", "Close and consolidation tool", "Period locks and WORM audit (engine)"] },
      { name: "Analytical engines", boxes: ["IFRS 9 ECL engine", "Risk and capital analytics", "FTP and ALM"] },
      { name: "Analysis and reporting", boxes: ["AI/BI dashboards on Metric Views", "Genie agents", "Regulatory reporting platform", "Databricks Apps"] },
    ],
    payloads: ["raw events", "conformed data", "journals", "trial balance", "exposures", "reconciled results", "statements"],
    legend: ["New", "Kept", "Retire", "Data flow"],
  },
  {
    id: "agentic",
    title: "Agentic finance platform: agents propose, people approve, governance watches the ledger",
    caption:
      "Agents ingest, validate, flag and draft; humans keep judgement, final approval, posting to the system of record, and policy change.",
    bands: [
      { name: "Finance operating model", boxes: ["AI control tower", "FP&A centre of excellence", "Value capture office"] },
      { name: "Core finance technology and data", boxes: ["Accounting hub (Databricks)", "ERP GL", "Unity Catalog lineage and DQ", "LLM gateway"] },
      { name: "AI-powered finance decisions", boxes: ["Reconciliation matcher", "Journal entry reviewer", "Variance narrator", "Balance-sheet twin and model-risk controls"] },
      { name: "Stakeholder engagement", boxes: ["Ask-the-ledger copilot (Genie)", "Self-serve AI/BI insight", "Living board and ALCO packs"] },
    ],
    payloads: ["governed answers", "matches"],
    legend: ["New", "Kept", "Data flow"],
  },
  {
    id: "agentic-detail",
    title: "The same platform, from systems to the person at the desk",
    caption:
      "Enterprise systems feed an integration layer; the agentic framework grounds on the lakehouse; automation drafts; finance actors approve in a workbench, a briefing or an app.",
    bands: [
      { name: "Enterprise systems and data", boxes: ["Core banking and channels", "Databricks lakehouse", "Legacy EDW / bespoke landing"] },
      { name: "Integration", boxes: ["APIs and events", "MCP gateway"] },
      { name: "Core finance", boxes: ["Packaged accounting engine (bought)", "ERP GL", "Close and consolidation"] },
      { name: "Agentic framework", boxes: ["Embedded finance agents (Agent Bricks)", "Orchestration", "Context grounding (Genie ontology)", "Human sign-off"] },
      { name: "Automation", boxes: ["Recon auto-match", "JE drafting", "Close conductor"] },
      { name: "Finance actors and experience", boxes: ["Reconciliation workbench", "CFO daily briefing", "Databricks Apps"] },
    ],
    payloads: ["proposals", "approved journals", "lineage"],
    legend: ["New", "Kept", "Data flow"],
  },
  {
    id: "governance",
    title: "Agentic governance: what stops an agent from posting",
    caption: "Agents propose. The control plane, the registry, segregation of duties, observability against the ledger and the guardrails decide what happens next.",
    bands: [
      { name: "Agentic governance", boxes: ["Agents propose", "Control plane and agent registry", "Agent IAM and SoD", "Observability and evaluations against the ledger", "Guardrails"] },
    ],
    legend: ["Control"],
  },
];

export const LIFECYCLE: { stage: string; change: "high" | "moderate"; note: string }[] = [
  { stage: "Originate", change: "high", note: "fee and origination accounting, initial recognition" },
  { stage: "Fund and disburse", change: "high", note: "cash, deferred fees, EIR start" },
  { stage: "Service", change: "moderate", note: "accrual, repayment, servicing income" },
  { stage: "Modify or restructure", change: "high", note: "modification vs extinguishment, ECL" },
  { stage: "Arrears", change: "high", note: "stage transfer, forbearance, write-off" },
  { stage: "Payoff and closure", change: "moderate", note: "derecognition, residual fee release" },
];
