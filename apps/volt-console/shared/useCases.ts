/**
 * A use case: one client story told across the four pillars, in the order a consultant demos it.
 *
 * The demo bar walks these steps. Each step opens a pillar screen at the right tab; nothing is staged or faked, every
 * screen shows what Databricks holds at that moment. Decided with Rakesh 2026-12-09: current state, future state with
 * the Agentic AI lane, agents run on Databricks, approvals, trace a number through FIM, architecture views, export.
 */
export type DemoView = "process" | "telemetry" | "console" | "approvals" | "fim" | "architect";

export interface DemoStep {
  id: string;
  label: string;
  view: DemoView;
  /** The tab inside the pillar: "future" for Process flows, "trace" for FIM, a Views tab for architect. */
  tab?: string;
  /** What the consultant says on this step. */
  say: string;
}

export interface UseCase {
  id: string;
  name: string;
  steps: DemoStep[];
}

export const USE_CASES: UseCase[] = [
  {
    id: "close-variance",
    name: "Month-end close and variance analysis",
    steps: [
      { id: "current", label: "Current state", view: "process", say: "Today's close, task by task, owner by owner, from the close tables in Databricks." },
      { id: "future", label: "Future state", view: "process", tab: "future", say: "The same close with an Agentic AI lane: agents take the repeatable work, people keep approval and sign-off." },
      { id: "agents", label: "Run agents", view: "telemetry", say: "Agents read the data first and raise what needs attention; ask them to explain the movement." },
      { id: "approve", label: "Approve by risk", view: "approvals", say: "Anything an agent proposes waits for a person, highest risk first, four eyes enforced." },
      { id: "trace", label: "Trace a number", view: "fim", tab: "trace", say: "Pick any balance and follow it back: statement line, account, posting rule, event, source." },
      { id: "arch", label: "Architecture", view: "architect", tab: "arch", say: "Business processes over the Databricks platform, one layer at a time." },
      { id: "map", label: "Capability map", view: "architect", tab: "map", say: "Where agents fit across all seven finance processes, and where the data already is." },
    ],
  },
];
