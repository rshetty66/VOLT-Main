import type { View } from "./App";

/**
 * The console's navigation: a side bar again (Rakesh, 2026-12-10: "stick to original side bars"), approved as
 * wireframes v7/v8.
 *
 *   Workspace           VOLT console, Workflows, Skill finder
 *   Industry solutions  Banking > Ledger design, Business events, Accounting events, Data lineage, Close, Flows
 *                       (Rakesh 2026-12-10, wireframes v19: in the order the data flows: product, what happens, how it
 *                       posts, where it lands, the close, then the views)
 *                       (Insurance and Asset management shown as coming soon)
 *   Admin               Chat history, Knowledge base, Usage
 *
 * The VOLT console is the main chat, as it was before the redesign. Banking's VOLT assistant sits inside Data lineage,
 * not in the side bar (Rakesh, 2026-12-10).
 *
 * `also` lists the screens that open from inside an entry, so the side bar keeps that entry highlighted. The file keeps
 * its old name so imports stay put; the pillars of the 2026-12-09 redesign now live under Banking.
 */
export type NavId = "console" | "workflows" | "skills" | "close" | "events" | "accounting" | "ledger" | "fim" | "flows" | "history" | "uploads" | "usage";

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
  /** Industries not built yet, shown dimmed. */
  soon?: string[];
}

export const NAV: NavGroup[] = [
  {
    title: "Workspace",
    items: [
      { id: "console", label: "VOLT console", full: "Brief Rudra and the specialists, and read their answers", view: "console", icon: "console", also: ["projects"] },
      { id: "workflows", label: "Workflows", full: "VOLT's multi-phase agent workflows, launched from one brief", view: "workflows", icon: "workflows", also: [] },
      { id: "skills", label: "Skill finder", full: "Find the VOLT skill pack for a task and read it", view: "skills", icon: "skills", also: [] },
    ],
  },
  {
    title: "Industry solutions",
    industry: "Banking",
    items: [
      { id: "ledger", label: "Ledger design", full: "Every product in the product master: how it posts, or why it does not yet", view: "ledger", icon: "ledger", also: [] },
      { id: "events", label: "Business events", full: "What happens in the bank, which system raises it, and the journals it creates", view: "events", icon: "analytics", also: [] },
      { id: "accounting", label: "Accounting events", full: "How each business event posts: rule, debit, credit and statement line", view: "accounting", icon: "ledger", also: [] },
      { id: "fim", label: "Data lineage", full: "Trace a business event from source to segment and open the rows behind any hop; the VOLT assistant sits here", view: "fim", icon: "ledger", also: [] },
      { id: "close", label: "Close", full: "The close, current and future state, with agent telemetry and the approvals inbox", view: "process", icon: "workflows", also: ["telemetry", "approvals"] },
      { id: "flows", label: "Flows", full: "Capability map, architecture, lifecycle and operating model", view: "architect", icon: "templates", also: ["templates"] },
    ],
    soon: ["Insurance", "Asset management"],
  },
  {
    title: "Admin",
    items: [
      { id: "history", label: "Chat history", full: "Saved chats in this engagement", view: "history", icon: "history", also: [] },
      { id: "uploads", label: "Knowledge base", full: "Files and links the agents can read when asked", view: "uploads", icon: "uploads", also: [] },
      { id: "usage", label: "Usage", full: "Model use and estimated spend", view: "usage", icon: "usage", also: [] },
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
