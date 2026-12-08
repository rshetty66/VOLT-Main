/**
 * Coverage: did the consolidation actually carry the work each specialist did?
 *
 * The complaint this answers is specific: agents produce 10,000 words, the deliverable lands at 2,400, and nothing
 * anywhere says so. Citation gates cannot see it, because every sentence left is perfectly well cited; what is missing
 * is whole workstreams. So each phase's own distinctive vocabulary is the yardstick: a phase whose words never appear in
 * the draft was summarised away, and it can be named.
 *
 * Deterministic on purpose, like G7: no model call, the same verdict every time, cheap enough to run on every request.
 */
import type { Gate } from "./research.js";

/** Words that carry no evidence. Kept short and blunt: the long tail helps nothing here. */
const STOP = new Set(
  ("the and for with that this from into over under their there they them then than when where which while what who whom whose " +
    "your our its upon also only must should would could shall will just more most both each other some any few very same own " +
    "does doing done have has had having being been were was are is not nor but if or so such too can may might must about across " +
    "after before between during through within without against because therefore however while these those")
    .split(" "),
);

const WORD = /[A-Za-z][A-Za-z0-9-]{4,}/g;
const FIGURE = /\d[\d,.]{2,}/g;

/**
 * The distinctive terms of one piece of text: words long enough to be substantive and not scaffolding, plus figures,
 * most repeated first. A term repeated inside a phase is what that phase was actually about.
 */
export function rareTerms(text: string, limit = 8): string[] {
  const counts = new Map<string, number>();
  for (const raw of (text ?? "").match(WORD) ?? []) {
    const term = raw.toLowerCase();
    if (STOP.has(term)) continue;
    counts.set(term, (counts.get(term) ?? 0) + 1);
  }
  for (const raw of (text ?? "").match(FIGURE) ?? []) {
    const number = raw.replace(/[.,]$/, "");
    if (number.replace(/\D/g, "").length >= 3) counts.set(number, (counts.get(number) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([term]) => term);
}

export interface CoverageRow {
  key: string;
  label: string;
  /** What this phase was about, as terms. */
  terms: string[];
  /** The terms the draft never used. */
  missing: string[];
  /** Share of the phase's terms found in the draft; null when the phase had nothing distinctive to test. */
  rate: number | null;
}

export interface CoverageReport {
  rows: CoverageRow[];
  /** Terms tested across every phase. */
  total: number;
  /** Terms found in the draft. */
  covered: number;
  /** Share of all terms carried through, 1 when there was nothing to test. */
  rate: number;
}

/** What each phase contributed, against what the deliverable kept. */
export function coverageReport(sections: { key: string; label: string; text: string }[], draft: string, limit = 8): CoverageReport {
  const haystack = (draft ?? "").toLowerCase();
  const rows: CoverageRow[] = sections.map((s) => {
    const terms = rareTerms(s.text, limit);
    const missing = terms.filter((t) => !haystack.includes(t.toLowerCase()));
    return { key: s.key, label: s.label, terms, missing, rate: terms.length ? Math.round(((terms.length - missing.length) / terms.length) * 100) / 100 : null };
  });
  const total = rows.reduce((n, r) => n + r.terms.length, 0);
  const missing = rows.reduce((n, r) => n + r.missing.length, 0);
  return { rows, total, covered: total - missing, rate: total ? Math.round(((total - missing) / total) * 100) / 100 : 1 };
}

/** How much of the work has to survive to call the consolidation a synthesis. */
export const COVERAGE_FLOOR = 0.6;

/**
 * G8. Fails when whole phases were summarised away, and names the phase and the terms it lost, so the rewrite that
 * follows can put them back. Null when no phase had anything distinctive to trace.
 */
export function coverageGate(report: CoverageReport, floor = COVERAGE_FLOOR): Gate | null {
  if (!report.total) return null;
  const lost = report.rows.filter((r) => r.rate !== null && r.rate < 1).sort((a, b) => (a.rate ?? 1) - (b.rate ?? 1));
  if (report.rate >= floor) {
    return { id: "G8", name: "Coverage", pass: true, detail: `${report.covered} of ${report.total} phase terms carried into the deliverable (${Math.round(report.rate * 100)}%)` };
  }
  const worst = lost.slice(0, 3).map((r) => `${r.label} lost ${r.missing.slice(0, 4).join(", ")}`).join("; ");
  return {
    id: "G8",
    name: "Coverage",
    pass: false,
    detail: `the deliverable carries ${report.covered} of ${report.total} phase terms (${Math.round(report.rate * 100)}%, the floor is ${Math.round(floor * 100)}%): ${worst}. Every workstream that ran must appear with its own findings, or be dropped on the record with a reason`,
  };
}

/**
 * A phase output as the synthesis sees it, cut at a word boundary. `omitted` is reported rather than swallowed: a model
 * told it is reading a truncated output can say so, where a silently clipped one just looks complete.
 */
export function clipForSynthesis(text: string, budget: number): { text: string; truncated: boolean; omitted: number } {
  const body = text ?? "";
  if (body.length <= budget) return { text: body, truncated: false, omitted: 0 };
  const cut = body.slice(0, budget);
  const at = cut.lastIndexOf(" ");
  const kept = at > 0 ? cut.slice(0, at) : cut;
  return { text: kept, truncated: true, omitted: body.length - kept.length };
}

/**
 * The length a synthesis should aim for, from the material it is given: about a third of it, never under 2,500 words
 * (the depth floor) and never over 8,000 (an executive will not read it).
 */
export function synthesisTargetWords(sourceWords: number): number {
  return Math.min(8_000, Math.max(2_500, Math.round((sourceWords || 0) * 0.3)));
}
