/** The four starter cards on the home screen: a category, an icon (components/Icon.tsx) and a prompt to edit. */
export interface Starter {
  category: string;
  phoneTitle: string;
  icon: string;
  title: string;
  /** One line under the title: what the answer gives you. */
  description: string;
  prompt: string;
}

export const STARTERS: Starter[] = [
  { category: "Close", phoneTitle: "Close", icon: "workflows", title: "Plan a faster close", description: "A day-by-day plan from 11 days to 5, quick wins first.", prompt: "Our month-end close takes 11 days and the board wants 5. Build a plan to get there, with the quick wins first." },
  { category: "Research", phoneTitle: "Market", icon: "search", title: "Scan a market", description: "Players, offers to banks and insurers, and recent deals.", prompt: "Map the finance transformation consulting market in Canada: the main players, what they sell to banks and insurers, and recent deals." },
  { category: "Accounting", phoneTitle: "IFRS 17", icon: "ledger", title: "Answer a treatment question", description: "IFRS 17 risk adjustment, compared with US GAAP LDTI.", prompt: "How should a Canadian insurer present the IFRS 17 risk adjustment, and how does it differ under US GAAP LDTI?" },
  { category: "Board", phoneTitle: "Board", icon: "analytics", title: "Draft a board paper", description: "One page on replacing the EPM tool: options, CA$ costs, risks.", prompt: "Draft a one-page board paper recommending whether to replace our EPM tool, with options, costs in CAD and risks." },
];

