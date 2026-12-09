/**
 * How each reconciliation pattern is computed, and what a pass looks like.
 *
 * `knowledge/taxonomy/recon_variance.json` names a pattern on every row of the inventory (MAP, TXN,
 * BAL, RCALC, RF, CTL, POS, ZERO, TIE) and the grain key it matches on, but carries no arithmetic:
 * the workbook says what to compare, how often and who owns it. This module states the arithmetic
 * once per pattern, so the drawer can put the formula beside the row instead of a bare count, and
 * substitutes the row's own side names so the reader sees it in their own words.
 *
 * It supplies no numbers. Every operand is named; the values come from the row or the warehouse, and
 * where a side has not been read the caller shows nothing rather than a zero.
 */

export interface ReconRowLike {
  agent_pattern?: string;
  pattern_name?: string;
  side_a_source?: string;
  side_b_compared_to?: string;
  match_grain_key?: string;
  default_tolerance_approach?: string;
}

export interface ReconFormula {
  pattern: string;
  name: string;
  /** The arithmetic in symbols, the same for every row of this pattern. */
  formula: string;
  /** The same arithmetic with this row's sides and grain key written in. */
  inWords: string;
  /** What the pattern calls "reconciled". */
  pass: string;
  /** True when the pattern compares counts of rows, false when it compares values. */
  counts: boolean;
}

interface Pattern {
  name: string;
  formula: string;
  pass: string;
  counts: boolean;
  /** The formula with the row's own operands substituted. */
  words: (a: string, b: string, key: string) => string;
}

const named = (value: string | undefined, fallback: string): string => (value ?? "").trim() || fallback;

const PATTERNS: Record<string, Pattern> = {
  MAP: {
    name: "Reference and mapping completeness",
    formula: "unmapped = |A| − |A ∩ B|",
    pass: "nil: no unmapped or orphan member",
    counts: true,
    words: (a, b, key) => `unmapped = rows of (${a}) − those rows that also appear in (${b}) on ${key}`,
  },
  TXN: {
    name: "Transaction matching",
    formula: "matched = |A ∩ B| on the grain key; unmatched = (|A| − matched) + (|B| − matched)",
    pass: "no unmatched row on either side, or a break within the tolerance the row states",
    counts: true,
    words: (a, b, key) => `matched = rows of (${a}) and (${b}) sharing one ${key}; unmatched = whatever each side has left over`,
  },
  BAL: {
    name: "Balance substantiation",
    formula: "difference = ΣA − ΣB",
    pass: "|difference| inside the row's tolerance, which is zero unless it states otherwise",
    counts: false,
    words: (a, b, key) => `difference = Σ(${a}) − Σ(${b}), rolled up to ${key}`,
  },
  TIE: {
    name: "Report and disclosure tie-out",
    formula: "difference = ΣA − ΣB, with A the reported figure and B the figure derived from the book",
    pass: "|difference| inside the row's tolerance, zero unless it states otherwise",
    counts: false,
    words: (a, b, key) => `difference = Σ(reported in ${a}) − Σ(derived from ${b}), at ${key}`,
  },
  ZERO: {
    name: "Nil balance",
    formula: "residual = ΣA",
    pass: "residual = 0",
    counts: false,
    words: (a, b, key) => `residual = Σ(${a}) at ${key}; ${b} is the expectation it is measured against`,
  },
  RCALC: {
    name: "Recalculation",
    formula: "difference = recomputed − recorded, line by line",
    pass: "max |difference| = 0 across every line",
    counts: false,
    words: (a, b, key) => `difference = (${a}) recomputed from its own inputs − (${b}) as recorded, line by line at ${key}`,
  },
  RF: {
    name: "Roll-forward",
    formula: "difference = closing − (opening + additions − reductions ± revaluation)",
    pass: "difference = 0",
    counts: false,
    words: (a, b, key) => `difference = (${a}) − the movement (${b}) carries from opening to closing, at ${key}`,
  },
  CTL: {
    name: "Control test",
    formula: "exceptions = rows where the predicate is false",
    pass: "exceptions = 0",
    counts: true,
    words: (a, b, key) => `exceptions = rows of (${a}) that fail the test (${b}) states, at ${key}`,
  },
  POS: {
    name: "Position and holdings",
    formula: "difference = Σ quantity A − Σ quantity B",
    pass: "|difference| inside the row's tolerance, zero unless it states otherwise",
    counts: false,
    words: (a, b, key) => `difference = Σ(quantity in ${a}) − Σ(quantity in ${b}) per ${key}`,
  },
};

const UNKNOWN: Pattern = {
  name: "Unclassified pattern",
  formula: "difference = A compared with B on the grain key",
  pass: "the row states its own tolerance; this screen does not infer one",
  counts: false,
  words: (a, b, key) => `difference = (${a}) compared with (${b}) on ${key}`,
};

/** The formula for one inventory row, in symbols and in the row's own words. */
export function reconFormula(row: ReconRowLike): ReconFormula {
  const code = (row.agent_pattern ?? "").trim().toUpperCase();
  const pattern = PATTERNS[code] ?? UNKNOWN;
  const a = named(row.side_a_source, "side A");
  const b = named(row.side_b_compared_to, "side B");
  const key = named(row.match_grain_key, "the grain key");
  return {
    pattern: code || "unknown",
    name: named(row.pattern_name, pattern.name),
    formula: pattern.formula,
    inWords: pattern.words(a, b, key),
    pass: pattern.pass,
    counts: pattern.counts,
  };
}

/** The patterns this screen knows, for a legend that can be read without opening a row. */
export const knownPatterns = (): Array<{ code: string; name: string; formula: string; pass: string }> =>
  Object.entries(PATTERNS).map(([code, pattern]) => ({ code, name: pattern.name, formula: pattern.formula, pass: pattern.pass }));
