/**
 * The three prose critics: contradiction, standard of proof, redundancy. Each is a separate fresh-context call with a
 * narrow charter, run in parallel, returning findings only, never a rewrite. Number provenance is not here because it is
 * not a judgement call: G7 checks that in code (shared/provenance.ts).
 *
 * The charters are deliberately narrow. A single general reviewer, which the console already has (shared/review.ts),
 * tends to pass anything fluent; three specialists that cannot see each other's work do not.
 */

export type CriticId = "contradiction" | "proof" | "redundancy";

export interface Critic {
  id: CriticId;
  name: string;
  /** What this critic alone looks for. One paragraph, in the reviewer's voice. */
  charter: string;
}

export const CRITICS: Critic[] = [
  {
    id: "contradiction",
    name: "Contradiction",
    charter:
      "You look only for internal disagreement in a draft. Find two statements that cannot both be true: figures that differ for the same thing, a date or period used two ways, a recommendation that undoes another, a section that denies what an earlier section asserted, or a claim that contradicts the request it answers. Ignore anything that is merely incomplete or vague. If two statements are in tension but reconcilable, say what reconciles them.",
  },
  {
    id: "proof",
    name: "Standard of proof",
    charter:
      "You judge whether a reviewer at a bank could act on this draft as written. For each recommendation, figure and conclusion: is the number sourced or tagged, is the standard or regulation named rather than alluded to, is the accountable role identified, is a cost or benefit stated before it is claimed, is anything asserted about the client that the request did not supply. Name what a reviewer would send back, and what evidence would settle it.",
  },
  {
    id: "redundancy",
    name: "Redundancy",
    charter:
      "You look only for material that carries no information: the same point made twice, a sentence that restates its own heading, filler that delays the point, a table or exhibit that repeats prose without adding a comparison, or a section that could be deleted with no fact lost. Name what to cut, and which single sentence should carry it instead. Do not ask for more content.",
  },
];

/** On unless VOLT_CRITICS=off: three extra model calls per deliverable, so a run that must not spend can turn them off. */
export const criticsEnabled = (): boolean => process.env.VOLT_CRITICS !== "off";

/** The system prompt for one critic. Findings-only output so the builder gets instructions, not a competing draft. */
export function criticSystem(critic: Critic): string {
  return [
    `You are the ${critic.name.toLowerCase()} critic. You did not write this draft and you have no loyalty to it.`,
    critic.charter,
    "Reply with PASS on the first line if you find nothing worth sending back.",
    "Otherwise reply with FINDINGS on the first line, then up to 3 lines, each starting \"- \", each naming one specific problem and the fix in the same line. No praise, no rewriting, no other text.",
  ].join("\n");
}

/**
 * Reads a critic's reply. Anything unreadable counts as no findings, so a broken critic never forces a rewrite; a
 * FINDINGS line with no usable bullets is treated the same way.
 */
export function parseFindings(text: string, max = 3): string[] {
  const t = text.trim();
  if (!/^[\s\W]*FINDINGS\b/i.test(t)) return [];
  return t
    .split("\n")
    .filter((line) => /^\s*[-*]\s+\S/.test(line))
    .map((line) => line.replace(/^\s*[-*]\s+/, "").trim().slice(0, 400))
    .slice(0, max);
}
