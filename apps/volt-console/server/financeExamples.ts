/**
 * Finance transformation reference examples: worked use cases (close and FP&A), the shared-service versus retained
 * sourcing taxonomy, the source-to-report data flow, target architectures and reusable templates. The data is
 * server/knowledge/finance-examples.json. It is a built-in reference like the APQC PCF, so the agents use it whenever
 * the task matches; it never reads the user's knowledge base. Every use case is linked to APQC PCF elements, reports in
 * the reporting inventory, VOLT agents and service catalogue offerings, so an answer can copy the example's structure
 * (current state, future state, improvement opportunities) and cite real ids. It is generic: no client, firm or named
 * client system is kept in it.
 */
import data from "./knowledge/finance-examples.json" with { type: "json" };
import catalogue from "./knowledge/service-catalogue.json" with { type: "json" };
import { cite, findPcfElement } from "./pcf.js";
import { REPORTS } from "./reportInventory.js";

export type ExampleCoverage = "full" | "partial" | "gap" | "screened_out";

export interface UseCase {
  id: string;
  stream: string;
  name: string;
  stage: string;
  status: string;
  unverified?: boolean;
  pcf: string[];
  reports: number[];
  agents: string[];
  offerings: string[];
  coverage: ExampleCoverage;
  missing: string;
  note?: string;
  problem?: string;
  roles?: string[];
  current_state?: string[];
  pain_points?: string[];
  opportunities?: string[];
  future_state?: string[];
  human_keeps?: string[];
}
interface Layer { layer: string; content: string }
export interface Architecture { id: string; name: string; pcf: string[]; reports: number[]; layers: Layer[]; notes: string[]; personas?: { persona: string; role: string }[]; unverified?: boolean }
export interface Domain { domain: string; pcf: string[]; shared_service: string[]; retained: string[] }
export interface Template { id: string; name: string; body: string }

export const EXAMPLES_SOURCE = data.source;
export const USE_CASES = data.use_cases as UseCase[];
export const ARCHITECTURES = data.architectures as Architecture[];
export const TAXONOMY = data.taxonomy as Domain[];
export const EXAMPLE_TEMPLATES = data.templates as Template[];
export const SECTIONS = ["use_cases", "taxonomy", "data_flow", "architectures", "templates"] as const;
type Section = (typeof SECTIONS)[number];

const OFFERING = new Map((catalogue.offerings as { id: string; name: string; coverage: string }[]).map((o) => [o.id, o]));
const pcfCite = (h: string) => { const e = findPcfElement(h); return e ? cite(e) : h; };
const reportName = (id: number) => { const r = REPORTS.find((x) => x.id === id); return r ? `${r.id}. ${r.name}` : String(id); };

const STOP = new Set(["and", "the", "for", "with", "of", "to", "in", "a", "an", "on", "by", "or", "use", "case", "example", "examples"]);
const stem = (w: string) => w.replace(/(ations|ation|ings|ing|ions|ion|ies|es|ed|s|e)$/, "").slice(0, 6);
const terms = (s: string) => s.toLowerCase().split(/[^a-z0-9&]+/).filter((w) => w.length > 1 && !STOP.has(w)).map(stem);

/** One searchable entry per use case, architecture, taxonomy domain and template; name words count three times. */
const index: { kind: Section; id: string; name: Set<string>; body: Set<string> }[] = [
  ...USE_CASES.map((u) => ({ kind: "use_cases" as const, id: u.id, name: new Set(terms(`${u.name} ${u.stream}`)), body: new Set(terms([u.problem, u.missing, u.note, ...(u.opportunities ?? []), ...(u.current_state ?? [])].join(" "))) })),
  ...ARCHITECTURES.map((a) => ({ kind: "architectures" as const, id: a.id, name: new Set(terms(a.name)), body: new Set(terms(a.layers.map((l) => `${l.layer} ${l.content}`).join(" "))) })),
  ...TAXONOMY.map((d) => ({ kind: "taxonomy" as const, id: d.domain, name: new Set(terms(d.domain)), body: new Set(terms([...d.shared_service, ...d.retained].join(" "))) })),
  ...EXAMPLE_TEMPLATES.map((t) => ({ kind: "templates" as const, id: t.id, name: new Set(terms(t.name)), body: new Set(terms(t.body)) })),
];

/** A use case with its ids resolved: PCF citations, report names and offerings with their catalogue coverage. */
export function useCaseCard(u: UseCase) {
  return {
    ...u,
    pcf: u.pcf.map(pcfCite),
    reports: u.reports.map(reportName),
    offerings: u.offerings.map((id) => { const o = OFFERING.get(id); return o ? `${id} ${o.name} (${o.coverage})` : id; }),
    ...(u.unverified ? { unverified: "Stage and status were read from partly legible material; confirm before relying on them." } : {}),
  };
}

const shortCase = (u: UseCase) => ({ id: u.id, stream: u.stream, name: u.name, stage: u.stage, coverage: u.coverage, worked: Boolean(u.current_state) });

/** Agent coverage per use case, for the service catalogue gap analysis. */
export function exampleCoverage() {
  return USE_CASES.map((u) => ({ use_case: `${u.id} ${u.name}`, coverage: u.coverage, agents: u.agents, ...(u.missing ? { missing: u.missing } : {}) }));
}

type ExamplesQuery = { query?: string; id?: string; section?: Section; limit?: number };
const source = () => ({ reference: `${EXAMPLES_SOURCE.name} (${EXAMPLES_SOURCE.version})`, note: EXAMPLES_SOURCE.note });

function sectionView(s: Section) {
  switch (s) {
    case "use_cases": return { use_cases: USE_CASES.map(shortCase), stage_gate: data.stage_gate, agent_pattern: data.agent_pattern };
    case "taxonomy": return { sourcing_rule: data.sourcing_rule, taxonomy: TAXONOMY.map((d) => ({ ...d, pcf: d.pcf.map(pcfCite) })) };
    case "data_flow": return { data_flow: data.data_flow, pattern: data.data_flow_pattern };
    case "architectures": return { architectures: ARCHITECTURES.map((a) => ({ ...a, pcf: a.pcf.map(pcfCite), reports: a.reports.map(reportName) })) };
    case "templates": return { templates: EXAMPLE_TEMPLATES, how_to_use: data.how_to_use };
  }
}

export function queryExamples(input: ExamplesQuery) {
  if (input.id) {
    const id = input.id.trim().toUpperCase();
    const u = USE_CASES.find((x) => x.id === id);
    if (u) return { use_case: useCaseCard(u), template: EXAMPLE_TEMPLATES[0], agent_pattern: data.agent_pattern, how_to_use: data.how_to_use, caveats: data.caveats, source: source() };
    const a = ARCHITECTURES.find((x) => x.id === id);
    if (a) return { architecture: { ...a, pcf: a.pcf.map(pcfCite), reports: a.reports.map(reportName) }, source: source() };
    const t = EXAMPLE_TEMPLATES.find((x) => x.id === id);
    if (t) return { template: t, how_to_use: data.how_to_use, source: source() };
    return { matched: 0, hint: `No example ${input.id}. Ids: ${[...USE_CASES, ...ARCHITECTURES, ...EXAMPLE_TEMPLATES].map((x) => x.id).join(", ")}.`, source: source() };
  }
  if (input.section) return { ...sectionView(input.section), source: source() };
  const q = [...new Set(terms(input.query ?? ""))];
  if (!q.length) return { sections: SECTIONS, use_cases: USE_CASES.map(shortCase), architectures: ARCHITECTURES.map((a) => `${a.id} ${a.name}`), templates: EXAMPLE_TEMPLATES.map((t) => `${t.id} ${t.name}`), how_to_use: data.how_to_use, source: source() };
  const hits = index
    .map((e) => ({ e, score: q.reduce((s, t) => s + (e.name.has(t) ? 3 : e.body.has(t) ? 1 : 0), 0) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, input.limit ?? 5);
  const matches = hits.map(({ e }) => {
    if (e.kind === "use_cases") return { kind: e.kind, ...shortCase(USE_CASES.find((u) => u.id === e.id)!) };
    if (e.kind === "architectures") return { kind: e.kind, id: e.id, name: ARCHITECTURES.find((a) => a.id === e.id)!.name };
    if (e.kind === "templates") return { kind: e.kind, ...EXAMPLE_TEMPLATES.find((t) => t.id === e.id)! };
    const d = TAXONOMY.find((x) => x.domain === e.id)!;
    return { kind: e.kind, ...d, pcf: d.pcf.map(pcfCite), sourcing_rule: data.sourcing_rule };
  });
  return {
    matched: matches.length,
    matches,
    hint: matches.length ? "Call again with id for the full worked example (current state, future state, improvement opportunities) and its linked PCF ids, reports, agents and offerings." : `No example matches; try a section (${SECTIONS.join(", ")}).`,
    source: source(),
  };
}

/** The lead's prompt rule: when to reach for the examples, and how to use them. */
export const EXAMPLES_GUIDE =
  "For agentic or automation use cases in close, controllership or FP&A (variance analysis, journal entries, reconciliations, deck checks, night-of-close packs, forecasting), shared-service versus retained sourcing decisions, the source-to-report data flow, or reference architectures for a reporting hub, allocations, model operations or LLMOps, call finance_examples and copy the matching example's structure (problem, current state, pain points, improvement opportunities, future state, what the human keeps, stage gate), rewritten for this client. It is a built-in reference: use it without asking, and never present its patterns as the client's facts.";
