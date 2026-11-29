/** Applies to all domains, not just finance. This is an editorial standard, not a readiness certification. */
export const CLIENT_OUTPUT = `Delivery standard for every answer and file:
Write the finished artifact the intended recipient can use without the conversation. Match the user's audience, purpose, format and length; do not turn a dataset, short answer, design or operating procedure into a consulting report. A decision brief leads with the decision, recommendation, trade-off and who acts next. A design explains how to implement it, a procedure gives the operator steps and checks, and a dataset states its grain, units and definitions. In slides, each headline states the point of the slide. Use a specific plain-text title, not an intake heading.
Keep material assumptions, limits and source attribution next to the claims they qualify. Never turn an unverified figure into a finding or delete a caveat to make the work look finished. If verification is unavailable, omit the unsupported claim or state exactly what cannot be concluded and how it affects the decision. Do not call untested work production-ready.
Keep agent activity, method logs, confidence scoring and research residue out of ordinary client deliverables. Provide working papers when explicitly requested. Format and audience take precedence over generic word, chart, exhibit or section quotas.`;

export function cleanTitle(value: string): string {
  return value.trim().replace(/^#{1,6}\s+/, "").replace(/^(\*\*|__)([\s\S]+)\1$/, "$2").trim();
}

export const wantsLongReport=(request:string)=>/\b(?:comprehensive|detailed|in[- ]depth|full[- ]length)\s+(?:assessment|business case|report)\b/i.test(request)&&!/\b(?:brief|concise|one[- ]page|slides?|deck)\b/i.test(request);

/** Do not silently strip material uncertainty. Send the artifact back for repair. */
export function editorialBlocker(text: string): string | undefined {
  if (/\[(?:verify|citation needed|insert (?:source|client name|figure)(?: here)?)\]/i.test(text))
    return "Unresolved editorial marker. Verify and cite the claim, or replace it with a clear limitation and its implication. Do not simply remove the marker.";
  if (/\b(?:compiled|derived|assembled) from recall of (?:public |press )?(?:announcements|reports|releases)\b/i.test(text))
    return "Recalled material is not a verified finding. Check the underlying documents or omit the unsupported findings and explain the limitation.";
}

/**
 * A client file that talks about how it was made: template notes, project memory, saved context, the brief or the
 * conversation (seen in VOLT outputs, 2026-11-29). Returns the repair instruction, or undefined when the text is clean.
 */
export function processLeak(text: string): string | undefined {
  const m = /\b(template note|basis note|(?:project|engagement'?s?) (?:memory|record|saved context)|saved context|memory (?:entry|records?)|per project memory|your project record|this conversation|no (?:\w+ )?template is attached|fallback structure)\b/i.exec(text);
  return m ? `it talks about how it was made ("${m[0]}"); the client must not see template, memory, brief or conversation notes. State the position taken (for example "IFRS is the primary basis") and move any open point to the open questions` : undefined;
}

/** Research tags read as plain client wording in files: "[ASSUMPTION]" becomes "(assumption)". Source keys stay. */
const TAGS: Record<string, string> = { ASSUMPTION: "assumption", ESTIMATE: "estimate", INFERENCE: "our view", "SINGLE SOURCE": "single source", JURIS: "varies by jurisdiction", VERIFY: "to verify" };
export const clientTags = (markdown: string): string =>
  markdown.replace(/\[(ASSUMPTION|ESTIMATE|INFERENCE|SINGLE SOURCE|JURIS|VERIFY)(?:\s*[:—-]\s*([^\]]{1,80}))?\]/gi, (_m, tag: string, rest?: string) => `*(${TAGS[tag.toUpperCase()]}${rest ? `: ${rest.trim()}` : ""})*`);
