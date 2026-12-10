/** The four starter cards on the home screen: a category, an icon (components/Icon.tsx) and a prompt to edit. */
export interface Starter {
  category: string;
  phoneTitle: string;
  icon: string;
  title: string;
  prompt: string;
}

export const STARTERS: Starter[] = [
  { category: "Close", phoneTitle: "Close", icon: "workflows", title: "Plan a faster close", prompt: "Our month-end close takes 11 days and the board wants 5. Build a plan to get there, with the quick wins first." },
  { category: "Research", phoneTitle: "Market", icon: "search", title: "Scan a market", prompt: "Map the finance transformation consulting market in Canada: the main players, what they sell to banks and insurers, and recent deals." },
  { category: "Accounting", phoneTitle: "IFRS 17", icon: "ledger", title: "Answer a treatment question", prompt: "How should a Canadian insurer present the IFRS 17 risk adjustment, and how does it differ under US GAAP LDTI?" },
  { category: "Board", phoneTitle: "Board", icon: "analytics", title: "Draft a board paper", prompt: "Draft a one-page board paper recommending whether to replace our EPM tool, with options, costs in CAD and risks." },
];

/**
 * The Banking VOLT assistant's starters. Two need no data and two ask for it, so the Databricks agent is called only
 * on those (shared/dataQuestion.ts). No bank is named.
 */
export const BANKING_STARTERS: Starter[] = [
  { category: "Close", phoneTitle: "Close", icon: "workflows", title: "Where agents fit in the close", prompt: "For a bank's month-end close, which steps can agents take, and which stay with the controller and the CFO?" },
  { category: "Ledger", phoneTitle: "Ledger", icon: "ledger", title: "Design a product's postings", prompt: "Design the business events and accounting events for a HELOC: the posting rules, debit and credit accounts, and the IFRS 9 staging entries." },
  { category: "Data", phoneTitle: "Journals", icon: "analytics", title: "Show journals by product", prompt: "Show me the journal lines by product for the latest period from Databricks, with the top 5 products." },
  { category: "Lineage", phoneTitle: "Trace", icon: "search", title: "Trace a balance", prompt: "Trace the latest balance of one GL account back to its source events and instruments in the data." },
];
