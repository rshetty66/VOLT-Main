/**
 * The gates as the console shows them: one call into shared/gates.ts with the run's own tool results as evidence, so what
 * a reader sees and what the server hands a draft back on (and what the eval scores) cannot drift apart.
 */
import { gatesFor } from "../shared/gates";
import type { Gate } from "../shared/research";
import type { Run } from "./runState";

/** Every tool result of the run, flattened: the only place a figure in the answer may come from. */
export function toolEvidence(run: Run): string {
  const lanes = run.laneOrder.flatMap((id) => run.lanes[id]?.activity ?? []);
  return [...run.activity, ...lanes]
    .filter((item) => item.kind === "tool" && !item.pending)
    .map((item) => `${item.text}: ${item.detail ?? ""}${item.data === undefined ? "" : ` ${JSON.stringify(item.data)}`}`)
    .join("\n");
}

/** The client view of the gates: the register checks G1, G2, G6 and number provenance G7. */
export function runGates(run: Run): Gate[] {
  if (!run.tier) return [];
  return gatesFor(run.text, run.sources, run.tier, toolEvidence(run), false);
}
