/**
 * What a client-facing VOLT deliverable looks like, read from the plugin so the console follows the same files as Claude Code:
 *   skills/client-deliverable-standards/SKILL.md      how to write it (answer first, quantified, sourced exhibits, voice)
 *   commands/run-client-deliverable.md, section 3     what it contains, in order (the table of contents)
 */
import { countVisuals } from "../shared/viz.js";
import { archQualityGaps, brokenVisualBlocks, isFinanceTransformation, missingViews } from "../shared/views.js";
import { CLIENT_OUTPUT } from "../shared/clientOutput.js";
import fs from "node:fs";
import path from "node:path";
import { PLUGIN_DIR, loadSkillBody } from "./catalog.js";
import { directAsk, quickAsk } from "../shared/asks.js";

const FRONTMATTER = /^---[\s\S]*?---\s*/;

/** Section 3 ("Synthesise") of the Client Deliverable Production command: the sections of the finished deliverable. */
export function deliverableStructure(pluginDir = PLUGIN_DIR): string | null {
  try {
    const text = fs.readFileSync(path.join(pluginDir, "commands", "run-client-deliverable.md"), "utf8");
    return /^## 3\. Synthesise[^\n]*\n([\s\S]*?)(?=^## )/m.exec(text)?.[1].trim() ?? null;
  } catch {
    return null;
  }
}

/** The writing standards, without their frontmatter. */
export function deliverableStandards(pluginDir = PLUGIN_DIR): string | null {
  return loadSkillBody("client-deliverable-standards", pluginDir)?.body.replace(FRONTMATTER, "").trim() ?? null;
}

const CONSOLE_RULES = `In this console the answer is read by the client, so:
- Do not mention agents, specialists, tools, routing, the console or how the work was done. Where the specialists disagreed, state the position taken and why, without naming them.
- Number the \`##\` sections so they can be cited in a meeting. The numbered section headings become the table of contents of the downloaded file.
- Do not name a consulting firm (EY, Deloitte, PwC, KPMG, Accenture, McKinsey and the like), including the owner of attached material, in a title or anywhere in the text, unless the user's own request names it; write "the firm" instead.
- Do not write notes about templates, project memory, saved context, the brief or this conversation. Take the position and move an open point to the open questions.
- Accounting basis: IFRS is the primary ledger unless the client names another. Other GAAPs (US GAAP, local GAAP, statutory, tax) are delta ledgers that hold only the differences, each with a coded entry. FX: revalue monetary items in the functional currency through P&L (IAS 21.28); translate to the presentation currency once, assets and liabilities at the closing rate, P&L at the average rate, with the difference in OCI (CTA). A trial balance piece shows one balanced trial balance exhibit: accounts as rows; IFRS base, each GAAP delta and the other-GAAP total; the presentation-currency amount with its rate type; a CTA line and a Total row where debits equal credits.`;

/**
 * How deep and how differentiated the deliverable must be. It maps onto the five sections of run-client-deliverable.md
 * (which stay the table of contents): the depth lives in the "###" sub-sections under them.
 */
/**
 * The JSON shapes of the process and architecture blocks and the eight required views. Part of the depth standard, and
 * also sent with a shorter piece that must carry the views: without the shapes the writer invents its own JSON, and
 * every view fails to draw (2026-11-29).
 */
export const VIEWS_GUIDE = `- For a process, a close calendar or a data lineage path, show it as a fenced \`\`\`process block, swimlanes the reader can click through step by step, holding one JSON object: {"title":"...","note":"the takeaway","lanes":["Entity accounting","Group reporting"],"steps":[{"id":"cut","lane":"Entity accounting","stage":"D-1","name":"Sub-ledger cut-off","system":"Oracle EBS","control":"Cut-off checklist","owner":"...","duration":"4h","status":"manual|automated|new","issue":"the pain point, if any","pcf":"9.3.2.6 Reconcile general ledger accounts [10824]","detail":"one or two sentences"}],"links":[{"from":"cut","to":"cons","label":"trial balance"}],"source":"..."}. One to six lanes (teams or systems), two to twenty-four steps, up to ten stages (days such as D-2 to D+5, or phases); every step names a lane exactly as listed; links name step ids (leave links out and the steps run in the order written). Give "pcf" only as the apqc_pcf tool returned it; leave it out otherwise. Keep step names under about six words and link labels to two or three: the flow is drawn to fit the page.
- For an architecture, platform, data or operating-model design, a fenced \`\`\`architecture block is a 3D layered stack with the systems and the data flows between them, holding one JSON object: {"title":"Technology reference architecture: ...","layers":[{"name":"Source systems","items":[{"name":"SAP ECC","status":"retire"},{"name":"Oracle EBS","status":"keep"}]},{"name":"Close and consolidation","items":[{"name":"OneStream","status":"new"}],"badge":"Recommended"}],"flows":[{"from":"SAP ECC","to":"OneStream","label":"journals"}],"note":"..."}. Two to seven layers listed from the foundation (sources) up to the consumption layer (reporting); one to four items per layer, each with a status: "new" (to be built or bought), "keep" (stays as it is) or "retire" (to be switched off); an optional short badge (Recommended, Risk); and four to eight flows, the main integrations, each naming a "from" and a "to" item exactly as spelled in the layers, with a one- or two-word label of the data that moves (journals, balances, master data, reports). Use the client's own systems from the request wherever they are named. Compare the options in the scoring table; draw another option as its own stack only when the choice turns on its architecture.

Required views. Every finance transformation deliverable (close, ledger, accounting hub, ERP or EPM, operating model) carries these eight, each as its own exhibit (its own slide in a deck), condensed to what an executive needs:
1. **Process view**: the end-to-end process as a \`\`\`process block (above), with APQC PCF ids from apqc_pcf on the steps.
2. **Process taxonomy**: a fenced \`\`\`taxonomy block, L1 cycle to L4 activity, marking where the change lands: {"title":"Record to report: where the change lands","l1":"Record to report","pcf":"9.0 Manage financial resources","groups":[{"name":"Perform general accounting","pcf":"9.3","processes":[{"name":"Reconcile accounts","pcf":"9.3.2.6","activities":[{"name":"Match intercompany balances","impact":"high"},{"name":"Review reconciliations","impact":"moderate"},"Archive evidence"]}]}],"note":"the takeaway","source":"APQC PCF v8.0 [S0x]"}. Two to six L2 groups, one to six L3 processes each, up to six L4 activities each; impact is "high", "moderate" or "low". Give PCF ids only as apqc_pcf returned them.
3. **Business reference architecture**: an \`\`\`architecture block titled "Business reference architecture: ..." whose layers are capability layers (for a bank: product and customer operations, data provisioning and quality, accounting rules and sub-ledger, general ledger and close, performance, risk and capital, reporting and disclosure) and whose items are capabilities, marked new, keep or retire.
4. **Technology reference architecture**: an \`\`\`architecture block titled "Technology reference architecture: ..." for the recommended target, layered as in the design-finance-architecture skill's reference architecture: source systems, provisioning area (data quality, reconciliation), accounting rules engine and detailed balances, general ledger (thin) and close, analytical engines (risk, IFRS 9, FTP), analysis and reporting; flows carry transactions, detailed balances, GL balances and reconciled results.
5. **Product lifecycle**: a fenced \`\`\`lifecycle block for the client's main product (a mortgage for a bank, a policy for an insurer): {"title":"Residential mortgage: where finance changes","product":"Residential mortgage","stages":[{"name":"Originate","finance":["Fees deferred (EIR)","IFRS 9 stage 1 ECL"],"today":"Fees adjusted by spreadsheet at month-end","change":"Rules engine posts fees and ECL at booking","impact":"high"}],"note":"the takeaway","source":"..."}. Three to seven stages from launch or origination to servicing, modification, arrears and closure or retirement; up to three finance touchpoints each.
6. **Finance information model (FIM)**: a fenced \`\`\`fim block tracing one key GL balance to its instruments and sources, with adjustments at both levels: {"title":"Finance information model: every mortgage balance traces to its contracts","balance":{"account":"1030 Residential mortgages","value":"CAD 4.2bn","status":"ties"},"chain":[{"level":"Source","items":["Core banking"]},{"level":"Instrument","items":["Mortgage contract","Daily position"]},{"level":"Accounting event","items":["Fee deferral (EIR)","ECL stage change"]},{"level":"GL balance","items":["1030 Residential mortgages"]},{"level":"Report","items":["Balance sheet","Segment P&L"]}],"adjustments":[{"level":"instrument","name":"EIR fee deferral","value":"-CAD 3.1M"},{"level":"gl","name":"ECL management overlay","value":"+CAD 2.0M"}],"keys":["Entity","Business line","Product","Credit stage"],"change":"what the transformation changes in lineage","source":"..."}. Three to six levels; status is ties, break, partly_traced or gl_only, and only as ledger_trace_gl_balance returned it, otherwise leave it out and say the figures are illustrative.
7. **AI finance lens**: an \`\`\`architecture block titled "AI finance lens: ..." with four layers from the foundation up: finance operating model (AI control tower, FP&A centre of excellence, value capture office), core finance technology and data (accounting hub, ERP GL, EPM, lineage and data quality, LLM gateway), AI-powered finance decisions (narrow finance agents such as reconciliation matcher, journal entry reviewer, variance narrator; balance-sheet twin; predictive models; model-risk controls) and stakeholder engagement (ask-the-ledger copilot, self-serve insight, living board and ALCO packs). Close each layer with a one-line so what for the CFO.
8. **Agentic finance platform**: an \`\`\`architecture block titled "Agentic finance platform: ..." with seven layers from the foundation up: enterprise systems and data, integration (APIs, events, MCP gateway), core finance, agentic framework (embedded agents, orchestration, context grounding, human sign-off), automation, finance actors and experience, and agentic governance (control plane, agent IAM and SoD, registry, observability, evaluations against the ledger, guardrails). Agents propose and people approve; benefits stay hypotheses until the client's baseline supports them. The design-finance-architecture skill's references/ai-finance-framework.md has the full menu and a worked rate-cut scenario.
Worked patterns for these views come from finance_examples: the shared-service versus retained split per process domain for the taxonomy, the source-to-report data flow (enter, stage, organize, translate, report, analyze, with a control at each hand-off) for the technology reference architecture, and the agentic use cases (what the agent does, what the human keeps) for the agentic finance platform. Rewrite them for the client; never present them as client facts.
The technology reference architecture also carries the guided walkthrough and the explore modes: give each item "flow" ("a" accounting, "r" risk, "ar" both), "coa" (any of "thin", "thick", "analytical"), "group" (1 to 5) and a one-sentence "detail"; give the spec "groups" (up to five key solution components, each {"name","platform"} with the platform only when the client named one), "ribbons" ({"a":[accounting flow stages],"r":[risk flow stages]}), "principles" (up to three Key principles sentences), "tiles" (three design-principle tiles {"title","text"}) and "steps" (up to 15, each {"title","text","on":[item names lit in that step]}, building the landscape from sources to reporting, one idea per step).`;

export const DEPTH_STANDARD = `### Depth and differentiation standard

This deliverable is read next to the work of other major consulting firms, and it should win the engagement. Write 3,500 to 6,000 words for an assessment, plan, design or business case (shorter only for a narrow question). Every section carries analysis, not description. Under the five sections above, use these \`###\` sub-sections:

1. **Executive summary** (the first section, \`## 1. Executive summary\`; 200 words or fewer, able to stand alone; open with one headline sentence, then four bullets that each lead with a number): the answer; the quantified prize as a range with its main driver; the recommended path and what it costs; the three decisions the client must take; and the one insight that changes how they should think about the problem.
2. **Findings**: \`### Current-state baseline\` (the client's numbers against APQC benchmarks from apqc_benchmark, and the seven-dimension maturity from score_maturity; any figure the client did not give is stated as an assumption); \`### Root causes\` (a MECE issue tree, each cause quantified and ranked by its contribution to the gap); \`### What good looks like\` (leading practice, with its source); \`### Worked business scenario\` (a realistic scenario for this client with illustrative data: a table of the inputs such as entities, volumes, FTEs, cost per transaction and cycle times, the calculation step by step, and the result against the target; every illustrative figure is tagged [ASSUMPTION] or [ESTIMATE], and a \`chart\` block shows it).
3. **Recommendations**: a recommendations table (recommendation, what changes, owner, priority, value, timing, dependency); \`### Options considered\` (three real options scored against weighted criteria in a table, what each costs and forecloses, and the condition under which another option wins); \`### Target operating model\` or \`### Target architecture\` (design principles, process, roles, systems, data and controls, with one diagram); \`### Business case\` (each value lever with its arithmetic, investment and run cost, NPV, IRR and payback from build_value_case and appraise_investment, a low, base and high range, sensitivity on the two drivers that move the answer, and when the benefits land); \`### Roadmap\` (phases with durations, milestones, dependencies, critical path, resourcing and governance, no-regret moves first, and a Gantt chart).
4. **Key risks and assumptions**: a risk register (risk, likelihood, impact, mitigation, owner); every assumption with how it will be validated; data gaps; and the regulatory and control implications for the client's sector and jurisdiction.
5. **Next steps**: the decisions needed in the next 30 days, a 30-60-90 day plan with owners, and what is needed from the client.

How it wins the work:
- Open with a point of view the client has not heard: a non-obvious, evidenced insight about their situation, not a restatement of the request.
- Be specific to this client. Their numbers, platform, regulator, scale and constraints appear throughout; nothing could be pasted into another client's document.
- Show the arithmetic so the reader can price your credibility, and give ranges with their drivers.
- Sequence with intent: what to do first and why, no-regret moves versus big bets, and what to stop doing.
- Name the trade-offs and the conditions under which you would advise differently.
- Never invent credentials, client names, case studies, statistics or quotes. A figure without a source is labelled [Estimate] with its basis, or [Verify]. Say what data you need rather than assuming it.

Exhibits and visuals: at least five exhibits, and at least four visuals. Most exhibits are tables with an Exhibit title, a Source line and a read-out that says what it means. The visuals are:
- At least two data charts, each a fenced \`\`\`chart block holding one JSON object: {"type":"...","title":"...","unit":"days","labels":["A","B"],"series":[{"name":"Today","values":[12,9]}],"note":"the one-line takeaway","highlight":"A","target":{"value":5,"label":"Target"},"source":"..."}. Every value a number, one \`values\` entry per label; note, highlight (the label to call out) and target (a reference line) are optional and make the point land. Pick the type that fits the message: "waterfall" for a bridge or walk (first and last labels are totals, the ones between are changes: budget to actual, NII walk, cost baseline to target), "bar" or "hbar" to compare (up to three series), "stacked" for the make-up of each total (two to six series), "combo" for a volume and a rate together (two series: bars, then a line on its own axis with "unit2"), "line" for a trend, "donut" for the split of one total, "kpi" for one to six headline tiles (series 0 the value, an optional series 1 the comparison, "better":"down" when a fall is good, optional "trends" of past values per tile), "heatmap" for a matrix such as a readiness or risk view (rows are series, columns are labels; "scale":"rag" with 1 red, 2 amber, 3 green). When the request names a chart (a waterfall, a heatmap, a before and after), draw that type, not a substitute. Only when the reader would ask "what is behind that bar", a bar, hbar, stacked or donut chart may add "drill":{"<label>":{"labels":[...],"series":[...]}} with the breakdown of that label (same series names, one level); readers click to open it. The numbers must be the ones in your tables.
- At least two Mermaid diagrams where a picture does the work: a flowchart (target architecture or process), a gantt (the roadmap), a quadrantChart (effort against impact), a pie (the split of one total). Plain short labels, no colours in the markup.
${VIEWS_GUIDE}
Put each visual next to the text it supports, with a one-line read-out under it.

Colour coding: in the priority, risk and status columns of tables write exactly High, Medium or Low (or Red, Amber or Green). The downloaded files colour these from the VOLT palette.

Files: when the user asks for a file (an Excel model, a deck, a Word report, a CSV, a PDF or a web page), put the full content in create_file and keep the chat answer short: the headline result, the key figures and what the file holds. Do not write the content twice. Give the file an action title. For a deck, each \`##\` is one slide whose heading states its message, with one exhibit and a source line: 14 slides at most, one idea per slide, the headline numbers as a "kpi" chart on the first content slide, and nothing about the chat, the download card or how the file was made. For a workbook, put inputs, calculations and outputs in separate tables and write formulas ("=B2*C2") instead of typed results, so the model recalculates when an input changes. For a web page, open each \`##\` section with a one-sentence point, put a "kpi" chart near the top, write lists of shifts, lessons or releases with a bold lead per item (they become cards), and close a section with "**So what:**" and a "Source:" line. Use the client template from list_templates when one fits.`;

/**
 * The evidence rules (URES v1 cardinal rules): what makes the deliverable auditable. Checked mechanically by
 * shared/research.ts, so the wording here and the gates there must agree.
 */
export const EVIDENCE_RULES = `### Evidence rules

Every figure and every factual claim must be traceable. A fluent answer with no evidence behind it is the failure these rules exist to prevent.

- Cite by source key. Every tool result comes back with a key, such as [S03], and S01 is always the client's own request and intake. Put the key after the sentence it supports: "The close takes 12 days against a 6.5 day median [S02]." Cite only keys the tools returned. A key you made up is a blocker.
- Never fabricate a source, URL, author, date or statistic. A memory of a paper is not a citation. If nothing supports a claim, tag it [INFERENCE] or [ASSUMPTION] and say what would verify it, or write "No verifiable source found for X". Absence of evidence is not evidence of absence.
- One source is a flag, not a fact. A claim that matters needs two independent keys, or the tag [SINGLE SOURCE].
- Express material uncertainty in the client's language and date time-sensitive findings. Do not put low-confidence claims in the executive summary. Confidence scoring belongs in requested working papers.
- Separate sourced fact ("According to [S04], ...") from your own synthesis ("Across the sources, the pattern suggests ...").
- Explain contradictory evidence or limitations wherever they affect a conclusion. Do not append a research diary, claim register or residue section unless the user asks for research working papers.`;

/** The instructions that make the lead agent's final answer a client deliverable. Empty when the plugin files are missing. */
export function leadDeliverableGuide(pluginDir = PLUGIN_DIR,longReport=false,views=false): string {
  const standards = deliverableStandards(pluginDir);
  const structure = deliverableStructure(pluginDir);
  if (!standards && !structure) return "";
  return [
    "## The final answer is a client deliverable",
    structure ? `The deliverable contains, in this order (from the VOLT Client Deliverable Production workflow):\n\n${structure}` : "",
    CONSOLE_RULES,
    longReport ? DEPTH_STANDARD : "Use only exhibits that make the answer clearer. Do not pad a deliverable to meet a word count.",
    !longReport && views ? `### Required views and how to write them\n\n${VIEWS_GUIDE}` : "",
    EVIDENCE_RULES,
    standards ? `### Client deliverable standards\n\n${standards}` : "",
    CLIENT_OUTPUT,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** What a specialist's notes follow: the same writing standards, since the notes can be handed to the client as an appendix. */
export function specialistDeliverableGuide(pluginDir = PLUGIN_DIR): string {
  const standards = deliverableStandards(pluginDir);
  return standards ? `## Writing standard\nCite the source key (such as [S03]) that every tool result returns, and never invent a source: tag an unsupported claim [INFERENCE] or [ASSUMPTION]. Your notes may go to the client as an appendix, so write them to the standard below. Go to the depth of a senior practitioner\'s client workpaper, not a summary. Include one worked example with illustrative data (a small table of inputs, the calculation, the result), each illustrative figure tagged [ASSUMPTION] or [ESTIMATE]. If your workstream designs an architecture, show it as one fenced \`\`\`architecture block (JSON: title, layers listed from foundation up, each with a name and one to four items given as {"name","status":"new|keep|retire"}, and "flows" of {"from","to","label"} naming those items). Visuals: up to two Mermaid diagrams (flowchart, gantt, quadrantChart or pie) and one data chart as a fenced \`\`\`chart block with JSON {"type":"bar|hbar|line|donut|stacked|combo|waterfall|kpi|heatmap","title":"...","unit":"...","labels":[...],"series":[{"name":"...","values":[...]}],"note":"takeaway","highlight":"label to call out"} (waterfall: first and last labels are totals); show other exhibits as tables.\n\n${standards}` : "";
}

// ── The depth check: a thin draft is sent back for one rewrite ────────────────────────────────────────────

export interface DepthReport {
  words: number;
  tables: number;
  exhibits: number;
  /** Fenced visuals: data charts and Mermaid diagrams. */
  visuals: number;
  /** What the draft lacks, in words the lead agent can act on. Empty when the draft meets the standard. */
  gaps: string[];
  ok: boolean;
}

export const MIN_WORDS = 2200;
const SECTION_CHECKS: [string, RegExp][] = [
  ["an executive summary", /executive summary|^##\s*(\d+[.)]\s*)?summary/im],
  ["findings (the current-state baseline and root causes)", /finding|current[- ]state|baseline|diagnos/i],
  ["recommendations, with options considered", /recommend/i],
  ["a business case (value, investment, NPV or payback)", /\b(NPV|IRR|payback|business case|ROI)\b/i],
  ["a roadmap (phases, milestones, dependencies)", /roadmap|phase \d|milestone/i],
  ["key risks and assumptions", /risk/i],
  ["next steps", /next steps/i],
];

/** Measures a final answer against the depth standard. Pure, so it can be tested and tuned without a model. */
export function assessDepth(markdown: string): DepthReport {
  const prose = markdown.replace(/```[\s\S]*?```/g, " ");
  const words = (prose.match(/\S+/g) ?? []).length;
  const tables = (markdown.match(/^\|[\s:-]+\|[\s|:-]*$/gm) ?? []).length;
  const exhibits = (markdown.match(/\*\*Exhibit\s+\d+/gi) ?? []).length;
  const visuals = countVisuals(markdown);
  const gaps: string[] = [];
  if (words < MIN_WORDS) gaps.push(`it is about ${words} words; a client deliverable of this kind needs 3,500 to 6,000, with real analysis in each section`);
  for (const [label, re] of SECTION_CHECKS) if (!re.test(markdown)) gaps.push(`it is missing ${label}`);
  if (tables < 3) gaps.push(`it has ${tables} table${tables === 1 ? "" : "s"}; it needs at least three (recommendations, options scored against criteria, a risk register) and five exhibits in all`);
  if (exhibits < 3) gaps.push("its exhibits are not labelled `**Exhibit N: title**` with a Source line and a read-out");
  if (visuals < 4) gaps.push(`it has ${visuals} visual${visuals === 1 ? "" : "s"}; it needs at least four: two data charts in \`\`\`chart blocks (JSON) and two Mermaid diagrams`);
  if (!/\bSource:/i.test(markdown)) gaps.push("no exhibit carries a Source line");
  if (isFinanceTransformation(markdown)) for (const v of missingViews(markdown)) gaps.push(`it is missing ${v}`);
  if (isFinanceTransformation(markdown)) gaps.push(...archQualityGaps(markdown));
  gaps.push(...brokenVisualBlocks(markdown));
  if (/\b(specialists?|sub-?agents?|consult_agent|find_agents)\b/i.test(prose)) gaps.push("it refers to specialists, agents or tools, which the client must not see");
  return { words, tables, exhibits, visuals, gaps, ok: gaps.length === 0 };
}

/** Whether a request calls for a full client deliverable rather than a short answer or a command. */
export function wantsDeliverable(prompt: string): boolean {
  const p = prompt.trim();
  if (!p || p.startsWith("/") || directAsk(p)) return false;
  return p.length >= 120 || /\b(plan|assess|assessment|design|business case|roadmap|strategy|recommend|diagnos\w*|benchmark|options|proposal|transform\w*|readiness|architecture|approach|case for)\b/i.test(p);
}

// The quick-ask and lookup classifiers live in shared/asks.ts, so the console can skip its intake questions for them.
export { directAsk, quickAsk };

/**
 * How every chat reply is laid out, short answers and follow-ups included. The console renders Markdown as it streams,
 * so a reply written as wrapped paragraphs reads as a wall of text; these rules make it scannable.
 */
export const CHAT_FORMAT = `## Answer layout (every reply, including short answers and follow-ups)
The console renders Markdown as the reply streams in. Write for scanning, never as wrapped paragraphs:
- Open with one **bold** sentence that gives the answer.
- Past about 80 words, use \`##\` and \`###\` headings and short bullets, one idea per bullet.
- Bold the key figures and decisions (**7 of 17 steps**, **CAD 1.2m**).
- Use a table whenever three or more items share the same attributes (steps, options, risks, documents).
- Keep each paragraph to three sentences or fewer.
- Put source keys at the end of the sentence or bullet they support, together ([S02][S03]); the console shows them as numbered source chips.`;

export const DIRECT_GUIDE = `Direct question: answer exactly what was asked, in chat, without consulting specialists and without a client deliverable (no executive summary, business case, roadmap, options or numbered sections), whatever the chat's scope says the outcome is. If the question is about the project's knowledge base, search it and use only the documents that answer it: leave out documents about other companies, clients or topics, and do not use the web when the user says to use only the knowledge base. When the answer is a list, give a table with one row per item and its source key. Say in one line what the sources do not show. Start with a "# " title that names the answer, and stay under 300 words unless the list itself is longer.`;

export const QUICK_GUIDE = `Quick request: answer it yourself, without consulting specialists. Get every figure from the analytics tools. If a file is asked for, make it with create_file: the tool results of this run (value case, benchmarks, maturity) are added to an Excel or CSV file as data sheets automatically, so do not retype them; add only the inputs and assumptions table. Then reply in under 200 words: the headline result, the key figures and what the file holds.`;

/** The instruction for the one rewrite of a thin draft. */
export function strengthenPrompt(report: DepthReport): string {
  return `Partner review. Your draft does not yet meet the depth standard for a client deliverable that has to win the work:
${report.gaps.map((g) => `- ${g}`).join("\n")}

Rewrite the complete deliverable. Keep everything that is strong and add what is missing, following the depth and differentiation standard and the section structure you were given. Use the analytics tools for every figure you add, and consult the specialists again if a section needs more depth. Return only the full revised deliverable, as the client will read it, with no commentary about this review.`;
}
