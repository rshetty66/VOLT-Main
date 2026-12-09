import type { View } from "./App";

/**
 * The console's information architecture: four pillars on the rail, everything else under More.
 *
 * Decided with Rakesh on 2026-12-09 (product definition v2): VOLT is a consultant platform for client demos, and the
 * whole app is Process flows, FIM, Orchestration and Views. Until each pillar gets its own screen (PRs 2-5 of the
 * redesign), a pillar opens the existing screen that carries it today, so nothing is lost on the way.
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
  /** Other screens that belong to this pillar, so the rail highlights it while they are open. */
  also: View[];
}

export const PILLARS: Pillar[] = [
  { id: "process", label: "Process flows", full: "Process flows: current and future state", view: "workflows", icon: "workflows", also: [] },
  { id: "fim", label: "FIM", full: "Finance information model: lineage from Databricks", view: "product", icon: "ledger", also: ["finance", "explorer", "ledger"] },
  { id: "orchestration", label: "Orchestration", full: "Orchestration: agents run the work", view: "console", icon: "agents", also: [] },
  { id: "views", label: "Views", full: "Views: architecture, taxonomy, lifecycle", view: "architect", icon: "templates", also: [] },
];

export interface MoreItem {
  view: View;
  label: string;
  /** Admin screens: hidden while the console is in client-safe (present) mode. */
  admin?: boolean;
}

/** Every other screen, kept reachable while the redesign lands. Engagement screens first, admin last. */
export const MORE: MoreItem[] = [
  { view: "history", label: "Chats" },
  { view: "uploads", label: "Knowledge base" },
  { view: "projects", label: "Project memory" },
  { view: "templates", label: "Templates" },
  { view: "services", label: "Services" },
  { view: "studio", label: "Intelligence Studio" },
  { view: "analytics", label: "Analytics" },
  { view: "quant", label: "Financial analytics" },
  { view: "finance", label: "Finance Studio" },
  { view: "explorer", label: "Lifecycle explorer" },
  { view: "ledger", label: "Ledger review", admin: true },
  { view: "agents", label: "Agent registry", admin: true },
  { view: "skills", label: "Skill finder", admin: true },
  { view: "usage", label: "Usage", admin: true },
  { view: "health", label: "Capability health", admin: true },
];

/** The pillar a screen belongs to, or null for a More screen. */
export function pillarOf(view: View): PillarId | null {
  return PILLARS.find((p) => p.view === view || p.also.includes(view))?.id ?? null;
}

/** The More list for the current mode: client-safe mode drops the admin screens. */
export function moreItems(present: boolean): MoreItem[] {
  return present ? MORE.filter((m) => !m.admin) : MORE;
}

/** Client-safe is the default: only an explicit "off" saved in this browser turns it off. */
export function presentDefault(saved: string | null): boolean {
  return saved !== "off";
}
