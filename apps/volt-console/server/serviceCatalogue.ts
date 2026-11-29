/**
 * Generic finance and consulting service catalogue, mapped to the VOLT agents, skills, tools and Studio agents that
 * serve each offering, so the chat can ask "which offerings have no agent?" or "what should we build next?". The data
 * is server/knowledge/service-catalogue.json: offerings by practice and family, each with its VOLT mapping, a coverage
 * rating (full, partial, gap) and, where coverage is short, the missing capability. It is a neutral framework: no
 * consulting firm, client or proprietary product is named in it.
 */
import data from "./knowledge/service-catalogue.json" with { type: "json" };
import { reportCoverage } from "./reportInventory.js";
import { exampleCoverage } from "./financeExamples.js";

export type Coverage = "full" | "partial" | "gap";

export interface Offering {
  id: string;
  practice: string;
  family: string;
  name: string;
  description: string;
  work_product: string;
  market: string;
  industries: string;
  agents: string[];
  skills: string[];
  tools: string[];
  studio: string[];
  coverage: Coverage;
  missing: string;
}

export interface Industry {
  id: string;
  name: string;
  group: string;
  coverage: string;
  capability: string;
  market: string;
}

export const CATALOGUE_SOURCE = data.source as { name: string; version: string; note: string };
export const OFFERINGS = data.offerings as Offering[];
export const INDUSTRIES = data.industries as Industry[];
export const PRACTICES = [...new Set(OFFERINGS.map((o) => o.practice))];

/**
 * Practices nearest VOLT's own goal (close, segment profitability, FP&A, ops reports for FS clients) weigh more when
 * gaps are ranked, so the build list starts where the CFO brain is going.
 */
const PRIORITY: Record<string, number> = {
  "Financial accounting advisory": 1.5,
  "Business and finance consulting": 1.25,
};
const FS = /bank|insur|capital market|wealth|asset manag|pension|credit union|financial (services|institution)/i;

const STOP = new Set(["and", "the", "for", "with", "of", "to", "in", "a", "an", "on", "by", "or", "services", "service"]);
const stem = (w: string) => w.replace(/(ations|ation|ings|ing|ions|ion|ies|es|ed|s|e)$/, "").slice(0, 6);
const terms = (s: string) =>
  s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map(stem);

const index = OFFERINGS.map((o) => ({
  o,
  name: new Set(terms(`${o.name} ${o.family}`)),
  body: new Set(terms(`${o.description} ${o.work_product} ${o.industries} ${o.missing}`)),
}));

const short = (o: Offering) => ({
  id: o.id,
  name: o.name,
  practice: o.practice,
  family: o.family,
  coverage: o.coverage,
  agents: o.agents,
  skills: o.skills,
  tools: [...o.tools, ...o.studio.map((s) => `studio:${s}`)],
  ...(o.missing ? { missing: o.missing } : {}),
});

function counts(list: Offering[]) {
  const c = { full: 0, partial: 0, gap: 0 };
  for (const o of list) c[o.coverage]++;
  return c;
}

/** Coverage per practice: how much of each practice VOLT can deliver today. */
export function coverageByPractice() {
  return PRACTICES.map((p) => ({ practice: p, ...counts(OFFERINGS.filter((o) => o.practice === p)) }));
}

/** Offerings ranked by how many query words they share, name and family words counting three times. */
export function searchOfferings(query: string, list: Offering[] = OFFERINGS, limit = 10): Offering[] {
  const q = [...new Set(terms(query))];
  if (!q.length) return [];
  const allowed = new Set(list);
  return index
    .filter(({ o }) => allowed.has(o))
    .map(({ o, name, body }) => ({ o, score: q.reduce((s, t) => s + (name.has(t) ? 3 : body.has(t) ? 1 : 0), 0) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((r) => r.o);
}

/**
 * Service families ranked by what is missing: a gap counts 2, a partial 1, weighted by how near the practice is to
 * VOLT's goal, plus half a point per FS offering. Each carries the missing capabilities named in the mapping and web
 * search queries for a market scan of demand.
 */
export function gapAnalysis(limit = 12, practice?: string) {
  const fams = new Map<string, Offering[]>();
  for (const o of OFFERINGS) {
    if (o.coverage === "full" || (practice && o.practice !== practice)) continue;
    const k = `${o.practice}|${o.family}`;
    fams.set(k, [...(fams.get(k) ?? []), o]);
  }
  const ranked = [...fams.entries()]
    .map(([k, list]) => {
      const [p, family] = k.split("|");
      const base = list.reduce((s, o) => s + (o.coverage === "gap" ? 2 : 1) + (FS.test(`${o.industries} ${o.name} ${o.description}`) ? 0.5 : 0), 0);
      return {
        practice: p,
        family,
        score: Math.round(base * (PRIORITY[p] ?? 1) * 10) / 10,
        gaps: list.filter((o) => o.coverage === "gap").length,
        partial: list.filter((o) => o.coverage === "partial").length,
        missing: [...new Set(list.map((o) => o.missing).filter(Boolean))].slice(0, 6),
        offerings: list.map((o) => `${o.id} ${o.name}`),
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
  return {
    ranked,
    market_scan: {
      how: "To size demand for a missing capability, run web_search on these queries (web search is on by default), or consult research-desk for a market intelligence brief, and cite the pages you retrieved. Search the knowledge base only if the user asks for it.",
      queries: ranked.slice(0, 5).map((r) => `${r.family} consulting demand ${new Date().getFullYear()}`),
    },
  };
}

type CatalogueQuery = { query?: string; practice?: string; coverage?: Coverage; agent?: string; gaps?: boolean; limit?: number };
const source = () => ({ framework: `${CATALOGUE_SOURCE.name} (${CATALOGUE_SOURCE.version})`, note: CATALOGUE_SOURCE.note });
const findPractice = (p?: string) => (p ? PRACTICES.find((x) => x.toLowerCase().includes(p.toLowerCase())) : undefined);

export function queryCatalogue(input: CatalogueQuery) {
  if (input.gaps) return { totals: counts(OFFERINGS), by_practice: coverageByPractice(), ...gapAnalysis(input.limit ?? 10, findPractice(input.practice)), report_templates: reportCoverage(), use_case_examples: exampleCoverage(), source: source() };
  return findOfferings(input);
}

/** Offerings by words and filters, with the coverage totals of everything the filters keep. */
export function findOfferings(input: CatalogueQuery) {
  const limit = input.limit ?? 10;
  const practice = findPractice(input.practice);
  let list = OFFERINGS;
  if (practice) list = list.filter((o) => o.practice === practice);
  if (input.coverage) list = list.filter((o) => o.coverage === input.coverage);
  if (input.agent) {
    const a = input.agent.toLowerCase();
    list = list.filter((o) => [...o.agents, ...o.skills, ...o.tools, ...o.studio].some((x) => x.toLowerCase() === a));
  }
  const hits = input.query?.trim() ? searchOfferings(input.query, list, limit) : list.slice(0, limit);
  const industries = input.query?.trim()
    ? INDUSTRIES.filter((i) => terms(input.query!).some((t) => terms(`${i.name} ${i.group}`).includes(t))).slice(0, 5)
    : [];
  return {
    matched: input.query?.trim() ? hits.length : list.length,
    totals: counts(list),
    offerings: hits.map(short),
    ...(industries.length ? { industries } : {}),
    practices: PRACTICES,
    hint: hits.length ? "Ask with gaps=true for the ranked list of missing agents and skills." : "No offering matches; try other words, a practice, or coverage='gap'.",
    source: source(),
  };
}
