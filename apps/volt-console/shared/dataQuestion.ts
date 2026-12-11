/**
 * Does this ask need data from the warehouse? (Rakesh, 2026-12-10: "VOLT console should have smarts when to avoid
 * Databricks if there is no data question".)
 *
 * The check runs before planning. Only a "yes" adds the read-only warehouse tools to the run; a "no" means no
 * statement runs. It is a plain word rule, so it costs nothing and reads the same every time, and the run's timeline
 * says why.
 */

export interface DataQuestion {
  yes: boolean;
  /** Short reason, shown as "Data question: yes (<why>)". */
  why: string;
}

/** Naming the warehouse or SQL is always a data ask. */
const NAMED = /\b(databricks|warehouse|sql|query|queries|select \* |unity catalog|bigquery|lakehouse|delta table)\b/i;
/** Asking for what is in the data: a count, a balance, rows, a trace of a real number. */
const ASK = /\b(how many|how much|count of|total(?:s)? (?:of|for|by)|sum of|list (?:the|all) (?:rows|records|journals|accounts|entries|tables)|show (?:me )?(?:the )?(?:rows|records|data|numbers|balances|journals|entries|figures)|pull (?:the )?(?:data|numbers|rows|figures)|from (?:the|our|my) (?:data|tables|ledger|books)|in (?:the|our|my) (?:data|tables)|trace (?:this|the|a|that) (?:number|balance|journal|figure|amount)|which (?:journals|accounts|tables|entities|products) |top \d+|latest (?:balance|journal|run|period)|actuals?)\b/i;
/** Data-shaped nouns that only count with a data verb or a period, so "explain what a journal is" stays advisory.
 * Includes the metric set's subjects (gates, FX, consolidation, close tasks, coverage, GAAP rules), 2026-12-11. */
const NOUN = /\b(journals?|balances?|gl accounts?|trial balance|ledger lines?|positions|transactions|tables?|rows|records|lineage|recon(?:ciliation)? breaks?|variance|flux|(?:control )?gates?|gate results|fx (?:residuals?|differences?|reconciliation|translation)|residuals?|consolidation runs?|eliminations|translation reserve|close tasks?|instruments|product coverage|gaap (?:differences?|delta|rules))\b/i;
const DATA_VERB = /\b(show|list|pull|get|find|count|sum|trace|break down|compare|which|what (?:is|was|are|were) (?:the|our))\b/i;
const PERIOD = /\b(20\d\d|q[1-4]|fy\d\d|this (?:month|quarter|period)|last (?:month|quarter|period)|period[- ]end|month[- ]end) /i;
/** Hypotheticals, explanations and designs stay advisory even when they mention data nouns. */
const ADVISORY = /\b(what if|what-if|suppose|imagine|explain|what is a|what are|why do|how should|how do (?:i|we)|design|draft|write|propose|recommend|best practice|pov|point of view|trade-?offs?|options)\b/i;

export function dataQuestion(prompt: string): DataQuestion {
  const p = ` ${prompt.replace(/\s+/g, " ").trim()} `;
  if (!p.trim()) return { yes: false, why: "empty ask" };
  if (NAMED.test(p)) return { yes: true, why: "names the warehouse or a query" };
  if (ASK.test(p)) return { yes: true, why: "asks for figures from the data" };
  if (NOUN.test(p) && (DATA_VERB.test(p) || PERIOD.test(` ${p} `)) && !ADVISORY.test(p)) return { yes: true, why: "asks about records in the books" };
  return { yes: false, why: ADVISORY.test(p) ? "advisory ask" : "no data asked for" };
}

/** The status line shown in the run's timeline. */
export function dataQuestionLine(q: DataQuestion): string {
  return q.yes ? `Data question: yes (${q.why}). Reading Databricks.` : `Data question: no (${q.why}). Databricks not queried.`;
}

export const DATA_LINE = /^Data question: (yes|no)\b/;
