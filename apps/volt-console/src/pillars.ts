import type { View } from "./App";

/**
 * The console's information architecture: four pillars on the rail, and nothing else.
 *
 * Decided with Rakesh on 2026-12-09 (product definition v2, then "hard cut now"): VOLT is a consultant platform
 * for client demos, and the whole app is Process flows, FIM, Orchestration and Views. Skills, agents and workflows
 * stay as the engine behind them. Seven screens were deleted (Services, Analytics, Financial analytics,
 * Intelligence Studio, Agent registry, Skill finder, Capability health). The screens listed in `also` are being
 * folded into their pillar by PRs 2-5 of the redesign; until then they open only from inside the pillar (for example
 * the setup checklist in Orchestration), never from the rail. Usage stays in the account menu.
 *
 * Wireframes v2 (approved by Rakesh 2026-12-09): the rail became numbered tabs in the top bar, in demo order, and the
 * labels read as a client would say them. Wireframes v3 (approved 2026-12-09, his "Finance Transformation
 * Workbench" reference) reordered them: [01] Process flows, [02] Finance process taxonomy, [03] FIM architecture &
 * process flows, [04] Agentic telemetry & approvals.
 */
export type PillarId = "process" | "fim" | "orchestration" | "views" | "console" | "workflows";

export interface Pillar {
  id: PillarId;
  label: string;
  /** The tab number shown before the label, in demo order. */
  num: string;
  /** Tooltip and accessible name. */
  full: string;
  /** The screen the pillar opens today. */
  view: View;
  /** Rail icon name (components/Icon). */
  icon: string;
  /** Screens being folded into this pillar, so the rail highlights it while they are open. */
  also: View[];
}

export const PILLARS: Pillar[] = [
  { id: "process", num: "01", label: "Process flows", full: "Process flows: current and future state", view: "process", icon: "workflows", also: [] },
  { id: "views", num: "02", label: "Finance process taxonomy", full: "Finance process taxonomy, architecture and lifecycle views", view: "architect", icon: "templates", also: ["templates"] },
  { id: "fim", num: "03", label: "FIM architecture & process flows", full: "FIM architecture and process flows: the finance model in Databricks, stage by stage", view: "fim", icon: "ledger", also: [] },
  { id: "orchestration", num: "04", label: "Agentic telemetry & approvals", full: "Agentic telemetry and approvals: agents run the work, people approve", view: "telemetry", icon: "agents", also: ["approvals"] },
  { id: "console", num: "05", label: "VOLT console", full: "VOLT console: brief Rudra and the specialists, and read their answers", view: "console", icon: "console", also: ["history", "uploads", "projects"] },
  { id: "workflows", num: "06", label: "Workflows", full: "Workflows: VOLT's multi-phase agent workflows, launched from one brief", view: "workflows", icon: "workflows", also: [] },
];

/** The pillar a screen belongs to, or null (only Usage, opened from the account menu). */
export function pillarOf(view: View): PillarId | null {
  return PILLARS.find((p) => p.view === view || p.also.includes(view))?.id ?? null;
}

/** Client-safe is the default: only an explicit "off" saved in this browser turns it off. */
export function presentDefault(saved: string | null): boolean {
  return saved !== "off";
}
