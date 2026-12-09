/**
 * G7, number provenance: the figures a draft states that no tool of the run ever returned.
 *
 * G1 asks whether a figure carries a source key; this asks whether the figure exists at all. A sentence with a figure,
 * no key and no tag is a candidate; it fails only when the value appears in no tool result of the run, compared by
 * magnitude so "42 million" is recognised as 42,000,000 and a rounding difference is the same figure. That keeps the
 * gate precise: a derived figure has to be tagged [INFERENCE] or [ASSUMPTION], which is the rule the evidence guide
 * already sets, and a genuine tool figure is never punished for how the model wrote it.
 *
 * Deterministic on purpose. Numbers are the one thing in a deliverable a machine can check better than a model, so this
 * gate is code, not a critic call: no tokens, no variance, and the same verdict every time.
 */
import { uncitedFigures, type Gate, type Tier } from "./research.js";

/** Unit multipliers prose uses. Longer spellings come first so "million" is not read as "m". */
const SCALES: [RegExp, number][] = [
  [/^(million|mn|mm)$/i, 1e6],
  [/^(billion|bn)$/i, 1e9],
  [/^(thousand|k)$/i, 1e3],
  [/^(percent|%)$/i, 1],
];

const AMOUNT = /(\d[\d,]*(?:\.\d+)?)\s*([a-z%]+)?/gi;

/**
 * The magnitudes stated in a piece of text. Commas are thousands separators, a trailing scale word multiplies, and a
 * percent stays the number the prose wrote so 38% in the draft meets 38 in a tool result.
 */
export function amounts(text: string): number[] {
  const out: number[] = [];
  for (const match of text.matchAll(AMOUNT)) {
    const base = Number(match[1].replace(/,/g, ""));
    if (!Number.isFinite(base)) continue;
    const word = match[2]?.toLowerCase();
    let value = base;
    for (const [re, scale] of SCALES) {
      if (word && re.test(word)) {
        value = scale === 1 ? base : base * scale;
        break;
      }
    }
    out.push(value);
  }
  return out;
}

/** True when two figures are the same number to within half a percent, so 42,000,000 meets "42.1 million". */
const same = (a: number, b: number) => Math.abs(a - b) <= Math.max(Math.abs(a), Math.abs(b)) * 0.005;

/** How many untraced figures a tier tolerates: none at the depths that carry evidence sections. */
const LIMIT: Record<Tier, number> = { QUICK: 0, STANDARD: 1, DEEP: 0, EXHAUSTIVE: 0 };

/**
 * The gate. `toolText` is every tool result of the run, concatenated (summaries and their data); it is the only place a
 * figure can come from. Null at QUICK depth, which is not gated at all.
 */
export function provenanceGate(markdown: string, toolText: string, tier: Tier): Gate | null {
  if (tier === "QUICK") return null;
  const corpus = amounts(toolText);
  const untraced = uncitedFigures(markdown)
    .map((sentence) => ({ sentence, values: amounts(sentence).filter((v) => !corpus.some((c) => same(v, c))) }))
    .filter((line) => line.values.length > 0);
  const limit = LIMIT[tier];
  if (untraced.length <= limit) {
    return {
      id: "G7",
      name: "Number provenance",
      pass: true,
      detail: `${corpus.length} figures came back from the tools; every figure without a key or tag matches one`,
    };
  }
  const shown = untraced
    .slice(0, 3)
    .map((line) => `"${line.sentence.slice(0, 110)}" states ${line.values.map((v) => v.toLocaleString("en-US")).join(", ")}, which no tool returned`)
    .join("; ");
  return {
    id: "G7",
    name: "Number provenance",
    pass: false,
    detail: `${untraced.length} figure(s) appear in no tool result of this run (the limit is ${limit}): ${shown}. Use the figure a tool returned, or tag the claim [INFERENCE] or [ASSUMPTION] and say what would verify it`,
  };
}
