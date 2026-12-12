import type { View } from "./App";

/**
 * The console's navigation: a side bar again (Rakesh, 2026-12-10: "stick to original side bars"), approved as
 * wireframes v7/v8.
 *
 *   Workspace   Console, Playbooks, Skill finder
 *   Banking     Ledger design, Business events, Accounting events, Data lineage, Close, Agent studio
 *               (in the order the data flows; Insurance and Asset management shown as coming soon)
 *   Library     Chats, Knowledge base
 *   Admin       Usage & billing, Settings
 *   (board-ready spec, Rakesh 2026-12-11)
 *
 * The VOLT console is the main chat, as it was before the redesign. Banking's VOLT assistant sits inside Data lineage,
 * not in the side bar (Rakesh, 2026-12-10).
 *
 * `also` lists the screens that open from inside an entry, so the side bar keeps that entry highlighted. The file keeps
 * its old name so imports stay put; the pillars of the 2026-12-09 redesign now live under Banking.
 */
export type NavId = "console" | "workflows" | "skills" | "close" | "events" | "accounting" | "ledger" | "fim" | "flows" | "history" | "uploads" | "usage" | "settings";

export interface NavItem {
  id: NavId;
  label: string;
  /** Tooltip and accessible description. */
  full: string;
  view: View;
  /** Side bar icon name (components/Icon). */
  icon: string;
  also: View[];
}

export interface NavGroup {
  title: string;
  /** Present for an industry: its entries sit under it, indented. */
  industry?: string;
  items: NavItem[];
  /** Industries not built yet, shown dimmed with a "Coming soon" chip. */
  soon?: string[];
}

/**
 * Board-ready spec (Rakesh, 2026-12-11): Workspace, Banking, Library, Admin. Workflows is shown as Playbooks and
 * Flows as Agent studio; the screens behind them (and their ids) are unchanged.
 */
export const NAV: NavGroup[] = [
  {
    title: "Workspace",
    items: [
      { id: "console", label: "Console", full: "Brief Rudra and the specialists, and read their answers", view: "console", icon: "console", also: ["projects"] },
      { id: "workflows", label: "Playbooks", full: "Multi-phase agent playbooks, launched from one brief", view: "workflows", icon: "workflows", also: [] },
      { id: "skills", label: "Skill finder", full: "Find the VOLT skill pack for a task and read it", view: "skills", icon: "skills", also: [] },
    ],
  },
  {
    title: "Banking",
    industry: "Banking",
    items: [
      { id: "ledger", label: "Ledger design", full: "Every product in the product master: how it posts, or why it does not yet", view: "ledger", icon: "ledger", also: [] },
      { id: "events", label: "Business events", full: "What happens in the bank, which system raises it, and the journals it creates", view: "events", icon: "analytics", also: [] },
      { id: "accounting", label: "Accounting events", full: "How each business event posts: rule, debit, credit and statement line", view: "accounting", icon: "ledger", also: [] },
      { id: "fim", label: "Data lineage", full: "Trace a business event from source to segment and open the rows behind any hop; the VOLT assistant sits here", view: "fim", icon: "ledger", also: [] },
      { id: "close", label: "Close", full: "The close, current and future state, open breaks, period variance, agent telemetry and the approvals inbox", view: "process", icon: "workflows", also: ["breaks", "variance", "telemetry", "approvals"] },
      { id: "flows", label: "Agent studio", full: "Agent readiness by finance area, capability map, architecture, lifecycle and operating model", view: "architect", icon: "templates", also: [] },
    ],
    soon: ["Insurance", "Asset management"],
  },
  {
    title: "Library",
    items: [
      { id: "history", label: "Chats", full: "Saved chats in this engagement", view: "history", icon: "history", also: [] },
      { id: "uploads", label: "Knowledge base", full: "Files and links the agents can read when asked", view: "uploads", icon: "uploads", also: [] },
    ],
  },
  {
    title: "Admin",
    items: [
      { id: "usage", label: "Usage & billing", full: "Model use and estimated AI spend", view: "usage", icon: "usage", also: [] },
      { id: "settings", label: "Settings", full: "Deck and document templates, and project memory", view: "templates", icon: "templates", also: [] },
    ],
  },
];

export const NAV_ITEMS: NavItem[] = NAV.flatMap((g) => g.items);

/** The side bar entry a screen belongs to. Every screen has one. */
export function navOf(view: View): NavId | null {
  return NAV_ITEMS.find((n) => n.view === view || n.also.includes(view))?.id ?? null;
}

/** Client-safe is the default: only an explicit "off" saved in this browser turns it off. */
export function presentDefault(saved: string | null): boolean {
  return saved !== "off";
}

export interface DataStatus {
  live?: boolean;
  source?: string;
  generated?: string | null;
}

/** The footer status line: where the data comes from and when it was last refreshed, never a raw error. */
export function dataStatusLine(s: DataStatus | null): string {
  if (!s || !s.source || s.source === "none") return "Not connected to Databricks";
  const at = s.generated ? (/(\d{1,2}:\d{2})/.exec(s.generated)?.[1] ?? s.generated) : "";
  const day = s.generated ? (/^(\d{4}-\d{2}-\d{2})/.exec(s.generated)?.[1] ?? "") : "";
  if (s.source === "warehouse") return `Connected to Databricks · last refresh ${at}`;
  if (s.source === "stale") return `Databricks (last good read) · last refresh ${day} ${at}`.trim();
  return `Databricks snapshot · last refresh ${day} ${at}`.trim();
}

/** The spend pill's label (spec: currency code, the period, never a bare number). */
export const spendLabel = (cad: string): string => `Est. AI spend: ${cad} (30 days)`;
