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
 */
export type PillarId = "process" | "fim" | "orchestration" | "views";

export interface Pillar {
  id: PillarId;
  label: string;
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
  { id: "process", label: "Process flows", full: "Process flows: current and future state", view: "process", icon: "workflows", also: [] },
  { id: "fim", label: "FIM", full: "Finance information model: lineage from Databricks", view: "fim", icon: "ledger", also: ["product", "finance", "explorer", "ledger"] },
  { id: "orchestration", label: "Orchestration", full: "Orchestration: agents run the work", view: "console", icon: "agents", also: ["approvals", "workflows", "history", "uploads", "projects"] },
  { id: "views", label: "Views", full: "Views: architecture, taxonomy, lifecycle", view: "architect", icon: "templates", also: ["templates"] },
];

/** The pillar a screen belongs to, or null (only Usage, opened from the account menu). */
export function pillarOf(view: View): PillarId | null {
  return PILLARS.find((p) => p.view === view || p.also.includes(view))?.id ?? null;
}

/** Client-safe is the default: only an explicit "off" saved in this browser turns it off. */
export function presentDefault(saved: string | null): boolean {
  return saved !== "off";
}
