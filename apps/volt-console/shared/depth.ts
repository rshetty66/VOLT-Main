/**
 * The depth contract: one computed set of numbers that both the prompt and the run are held to.
 *
 * A brief that asks for "10 minutes" and a runtime that calls 2,200 words the floor are two different standards, and the
 * draft lands between them: thin enough to satisfy the brief, too thin to be a deliverable. So the numbers are computed
 * once, from the user's own answers, with a floor that can never fall below what the runtime calls deliverable.
 *
 * Everything here is derived, never typed: change the view count and the section, word and minute figures move with it.
 */

/** Close reading pace, words a minute. Fast enough for a partner, slow enough to hold a caveat. */
const READING_WPM = 250;

export interface DepthContract {
  /** How many views the page argues, one per opening section. */
  views: number;
  /** Body sections, excluding the closing decision. */
  sections: number;
  /** Word floor, never below the runtime's own deliverable floor. */
  wordsMin: number;
  wordsMax: number;
  /** Minutes of close reading at 250 words a minute. */
  minutes: number;
  /** Minutes to skim from the action titles alone, which is the read an executive actually does first. */
  skim: number;
  charts: number;
  diagrams: number;
}

const WORD_NUMBERS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/**
 * The first number in a piece of text, as digits or as a word. It keeps scanning past words that are not numbers, so
 * "real-time capital and liquidity (four views)" still reads as four rather than nothing.
 */
export function numberWord(text: string): number | null {
  for (const m of (text ?? "").matchAll(/(\d[\d,]*)|([a-z]+)/gi)) {
    if (m[1]) return Number(m[1].replace(/,/g, ""));
    const n = WORD_NUMBERS[(m[2] ?? "").toLowerCase()];
    if (n) return n;
  }
  return null;
}

/** The highest count of sections named, so "6-8 sections" means eight and "6 sections" means six. */
export function sectionCount(text: string): number | null {
  const range = /(\d+)\s*(?:-|to)\s*(\d+)\s*sections?/i.exec(text ?? "");
  if (range) return Math.max(Number(range[1]), Number(range[2]));
  const single = /(\d+)\s*sections?/i.exec(text ?? "");
  return single ? Number(single[1]) : null;
}

/**
 * The contract for a brief. Views come from the request, sections from the request or from the views, and every figure
 * is clamped so a careless answer cannot ask for a four-page essay or a one-line answer.
 */
export function depthContract(input: { views?: string; len?: string }): DepthContract {
  const views = clamp(numberWord(input.views ?? "") ?? 4, 3, 6);
  const sections = clamp(sectionCount(input.len ?? "") ?? views + 4, 6, 10);
  // The floor has to clear the runtime's deliverable standard (MIN_WORDS in server/deliverable.ts), or the brief and
  // the depth review pull in opposite directions.
  const wordsMin = Math.max(2_400, sections * 320);
  const wordsMax = Math.max(wordsMin + 800, sections * 500);
  const minutes = Math.round(wordsMax / READING_WPM);
  // An executive reads the action titles first, at roughly twice the pace of close reading. Reporting both is what keeps
  // a "10 minutes" brief honest without letting the page shrink below the depth floor.
  return { views, sections, wordsMin, wordsMax, minutes, skim: Math.max(1, Math.round(minutes / 2)), charts: 2, diagrams: 1 };
}
