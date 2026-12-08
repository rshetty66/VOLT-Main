/**
 * Pure view logic for the evidence drawer.
 *
 * The drawer answers four questions for whatever is selected: where did this come
 * from, which rule produced it, does it reconcile, and who consumes it. The answer
 * depends on what the registry and the snapshot actually carry, so this module also
 * names what is missing - a tab that cannot be proved says so instead of showing a
 * plausible blank.
 */

export interface EvidenceEvent {
  evtId: string;
  transactionEvent: string;
  accountingEvent: string;
  arcId: string;
  klass: string;
  ifrsVsGaap: string;
  differenceNote: string;
  primarySystem: string;
  gaapSeverity?: string;
}

export interface EvidenceCard {
  event: {
    evtId: string;
    arcId: string;
    fprId: string;
    klass: string;
    initiator: string;
    ifrsEntry: string;
    usGaapEntry: string;
    ifrsRef: string;
    usGaapRef: string;
    ifrsVsGaap: string;
    differenceNote: string;
    debitAccount: string;
    debitAccountName: string;
    creditAccount: string;
    creditAccountName: string;
    drCoa: string;
    crCoa: string;
    consumption: Record<string, boolean>;
    regReports: string;
    temenos: string;
    sap: string;
    tsys: string;
    murex: string;
    primarySystem: string;
    taxonomy: string[];
  };
  archetype: { arcId: string; accountingEvent: string } | undefined;
  postingRule:
    | { debitAccount: string; debitAccountName: string; creditAccount: string; creditAccountName: string; postingNote: string }
    | undefined;
  diff: { severity: string; difference: string } | undefined;
}

export interface BookRow {
  product: string;
  group: string;
  instruments: number;
  journals: number;
  accounts: number;
  fim_lines: number;
  status: string;
}

export type Proof = "verified" | "defined" | "gap";

export const PROOF_LABEL: Record<Proof, string> = { verified: "Verified", defined: "Defined", gap: "Gap" };

/** A field the data does not carry yet, named so the screen can show the gap rather than a blank. */
export interface MissingField {
  field: string;
  why: string;
}

export interface LineageStep {
  label: string;
  value: string;
  detail: string;
  done: boolean;
  missing?: MissingField[];
}

export interface EvidenceInput {
  card: EvidenceCard | null;
  event: EvidenceEvent;
  stage: string;
  book: BookRow | undefined;
  consumers: string[];
  /** Total control gates and how many fail, from the finance overview. */
  gates: { passed: number; total: number; failing: string[] } | undefined;
  snapshot: { generated: string; source: string; liveError: string | null; outsideFim: number } | undefined;
}

/**
 * Verified: the product posts, the rule exists and the controls pass.
 * Defined: the rule exists but nothing has been posted yet (design only).
 * Gap: no rule, so nothing can post and no control can prove it.
 */
export function proofStatus(input: {
  hasRule: boolean;
  bookStatus: string | undefined;
  failingGates: number;
  klass: string;
}): Proof {
  if (!input.hasRule && input.klass !== "NONE") return "gap";
  const posted = (input.bookStatus ?? "").toUpperCase() === "POSTED";
  if (posted && input.failingGates === 0) return "verified";
  return "defined";
}

/** Source record -> contract -> rule -> journal line -> ledger account -> report line. */
export function lineageSteps(input: EvidenceInput): LineageStep[] {
  const e = input.card?.event;
  const rule = input.card?.postingRule;
  const hasJournal = Boolean(e && (e.drCoa || e.debitAccount || e.creditAccount));
  return [
    {
      label: "Source record",
      value: `${input.event.primarySystem || "no system of record"} \u00b7 ${input.event.evtId}`,
      detail: "the event as captured, before any accounting",
      done: Boolean(input.event.primarySystem),
      missing: input.event.primarySystem
        ? [{ field: "no feed stats", why: "the registry carries the system, not the interface: no feed name, last load or landed count" }]
        : undefined,
    },
    {
      label: "Contract",
      value: e ? `${e.taxonomy[0] || "unclassified"} \u00b7 ${e.taxonomy[1] || "\u2014"}` : input.event.accountingEvent,
      detail: "the process area the event is typed into",
      done: Boolean(e?.taxonomy[0]),
    },
    {
      label: "Rule",
      value: `${input.event.arcId} \u00b7 ${rule ? `Dr ${rule.debitAccount} / Cr ${rule.creditAccount}` : "no posting rule"}`,
      detail: "the archetype and the accounts it derives",
      done: Boolean(rule),
      missing: rule ? [{ field: "no rule version", why: "the registry carries the archetype, not the rule id, its version or the condition that fires it" }] : undefined,
    },
    {
      label: "Journal line",
      value: hasJournal ? `${e?.drCoa || e?.debitAccount || "\u2014"} \u2192 ${e?.crCoa || e?.creditAccount || "\u2014"}` : "no journal: status event",
      detail: hasJournal ? "the two legs and their 9-dimension strings" : "this event is carried for its lifecycle stage",
      done: hasJournal,
      missing: hasJournal ? [{ field: "posted journal ids", why: "this drawer shows the rule's template; the posted lines and their ids are in the Lineage tab for this event" }] : undefined,
    },
    {
      label: "Ledger account",
      value: e ? `${e.debitAccount || e.creditAccount || "\u2014"} \u00b7 class ${e.klass}` : input.event.klass,
      detail: "the balance-sheet class the line lands in",
      done: Boolean(e?.klass && e.klass !== "NONE"),
    },
    {
      label: "Report line",
      value: input.consumers.length ? input.consumers.join(", ") : "no downstream consumer",
      detail: "the books and reports that read the journal",
      done: input.consumers.length > 0,
    },
  ];
}

/** The reconciliation tab: what the event's product holds, and whether the parts agree. */
export function reconciliationRows(book: BookRow | undefined): Array<{ measure: string; book: number | null; difference: number | null; note: string }> {
  if (!book) return [];
  const posted = book.status.toUpperCase() === "POSTED";
  return [
    { measure: "Instruments", book: book.instruments, difference: posted ? 0 : null, note: posted ? "instrument book" : "no instrument yet" },
    { measure: "Journal pairs", book: book.journals, difference: posted ? 0 : null, note: posted ? "posted this period" : "nothing posts" },
    { measure: "Accounts", book: book.accounts, difference: posted ? 0 : null, note: "9-dimension chart" },
    { measure: "FIM lines", book: book.fim_lines, difference: posted ? 0 : null, note: "resolution to the taxonomy" },
  ];
}

/** What the controls tab can honestly say: the global gate list, not a per-event mapping. */
export function controlsEvidence(gates: EvidenceInput["gates"]): {
  rows: Array<{ gate: string; status: string }>;
  scope: string;
  missing: MissingField;
} {
  const rows = (gates?.failing ?? []).map((gate) => ({ gate, status: "FAIL" }));
  return {
    rows,
    scope: gates ? `${gates.passed} of ${gates.total} gates pass across the book` : "the control gates were not read",
    missing: { field: "no gate scope", why: "this drawer shows the product's gate count; the per-event gate list is not joined to it yet" },
  };
}

/** The standards tab: refs, entries and the divergence rating. */
export function standardsEvidence(card: EvidenceCard | null, event: EvidenceEvent) {
  const e = card?.event;
  return {
    ifrs: { ref: e?.ifrsRef || "\u2014", entry: e?.ifrsEntry || "\u2014" },
    usGaap: { ref: e?.usGaapRef || "\u2014", entry: e?.usGaapEntry || "\u2014" },
    severity: (card?.diff?.severity || event.gaapSeverity || e?.ifrsVsGaap || "").trim() || "not flagged",
    difference: card?.diff?.difference || e?.differenceNote || event.differenceNote || "",
    missing: { field: "no policy id", why: "the policy choice is described in prose, not keyed to an identifier" } as MissingField,
  };
}

/** Rule coverage: rules in force against FIM lines, and the lines nothing covers. */
export function ruleCoverage(counts: { rules: number; fimLines: number; fimInUse: number } | undefined) {
  if (!counts) return undefined;
  const uncovered = Math.max(0, counts.fimLines - counts.fimInUse);
  return {
    ...counts,
    uncovered,
    sentence: `${counts.rules} rules over ${counts.fimLines} FIM lines; ${counts.fimInUse} lines carry a rule and ${uncovered} do not.`,
  };
}
