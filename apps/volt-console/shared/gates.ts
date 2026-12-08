/**
 * The whole gate set in one place: the register checks G1 to G6 (shared/research.ts) and G7 number provenance
 * (shared/provenance.ts). The console renders these, the partner-review pass hands a draft back on them, and the eval
 * scorecard scores them, so a draft cannot pass in one place and fail in another.
 */
import { evidenceGates, type Gate, type SourceRecord, type Tier } from "./research.js";
import { provenanceGate } from "./provenance.js";

/**
 * Every gate for a draft. `toolText` is every tool result of the run, concatenated: it is what G7 judges a stated figure
 * against. A run with no tool results therefore fails G7 on any untagged figure, which is the honest reading of a deep
 * answer that cites no evidence at all.
 */
export function gatesFor(draft: string, sources: SourceRecord[], tier: Tier, toolText: string, workingPapers = true): Gate[] {
  const provenance = provenanceGate(draft, toolText, tier);
  return [...evidenceGates(draft, sources, tier, workingPapers), ...(provenance ? [provenance] : [])];
}

/** A failed gate set as the instruction the lead agent is handed back: one line per gate, with what to fix. */
export function gateHandback(failed: Gate[]): string {
  return [
    "The evidence gates sent this draft back. Fix each one, then return the whole corrected answer as the client will read it, with no note about this review:",
    ...failed.map((g) => `- ${g.id} ${g.name}: ${g.detail}`),
  ].join("\n");
}
