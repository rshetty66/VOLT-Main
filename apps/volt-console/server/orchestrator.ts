/**
 * VOLT agentic runtime on the Claude API.
 *
 * Three run kinds, mirroring the capabilities VOLT validates:
 *   - orchestrate: Rudra (VOLT's master orchestrator) plans, finds agents and
 *     skills, and delegates to specialists through `consult_agent` - several
 *     consults in one turn run in parallel.
 *   - agent: talk to one VOLT agent directly with its own system prompt.
 *   - workflow: run one of VOLT's multi-phase workflows (including the hand-maintained
 *     agentic program lifecycle and its accelerators, launched by id or /volt:run-<id>). Phases run in
 *     order; agents within a phase run in parallel and see prior phases'
 *     outputs; Rudra then synthesises the executive deliverable.
 *
 * Every agent is a manual streaming tool loop so the UI can show progress
 * updates, tool calls and text as they happen.
 */
import { attachmentsBlock, limitText, registerAttachments } from "./attachments.js";
import type { Attachment } from "../shared/attachments.js";
import { followUpPrompt, lastRequest, priorTurnsBlock } from "../shared/followUp.js";
import { lateForRewrite, runBudgetMs } from "./budget.js";
import crypto from "node:crypto";
import { MAX_HANDBACKS, wantsReviewInText } from "../shared/review.js";
import { independentReview } from "./reviewer.js";
import Anthropic from "@anthropic-ai/sdk";
import type { AgentDef, Catalog, WorkflowDef } from "./catalog.js";
import { assessDepth, CHAT_FORMAT, leadDeliverableGuide, MIN_WORDS, VIEWS_GUIDE, specialistDeliverableGuide, strengthenPrompt, DIRECT_GUIDE, directAsk, QUICK_GUIDE, quickAsk, wantsDeliverable } from "./deliverable.js";
import { CLIENT_OUTPUT, editorialBlocker, processLeak, wantsLongReport } from "../shared/clientOutput.js";
import { missingViews, needsViews, trialBalanceGap } from "../shared/views.js";
import { deliverablePatternGuide } from "./deliverablePatterns.js";
import { MISTRAL_WEB_GUIDE, SourceRegistry, WEB_RESEARCH_GUIDE, registerMistralCitations, registerWebBlock, sourceForTool, webCitationKeys } from "./research.js";
import { gatesFor } from "../shared/gates.js";
import { clipForSynthesis, coverageGate, coverageReport, synthesisTargetWords } from "../shared/coverage.js";
import { runCritics } from "./critics.js";
import { GOAL_GUIDE, PLAN_TOOL, goalToolDefs, planGoal } from "./goals.js";
import { KNOWLEDGE_TOOL, asksForKnowledge, knowledgeNote, knowledgeToolDef, runKnowledgeTool } from "./knowledge.js";
import { ANIMATION_GUIDE, MCP_BETA, animationChartEnabled, animationChartParams, asksForAnimation, stripMcpBlocks } from "./animationChart.js";
import { memoryBlock } from "./memory.js";
import { listUploads, readUploadText } from "./uploads.js";
import { LEDGER_GUIDE, checkLedgerFigures, isLedgerTool, ledgerEnabled, ledgerToolDefs, runLedgerTool } from "./ledger.js";
import { CONSULTED_TOOLS, ORCHESTRATOR_TOOLS, QUICK_TOOLS, SPECIALIST_TOOLS, type ToolName, runConsoleTool, runLocalTool, schemas, toolDefs, withDataTools } from "./tools.js";
import { dataQuestion, dataQuestionLine } from "../shared/dataQuestion.js";
import { answerDataQuestion, dataLaneEnabled } from "./dataAnswer.js";
import { ORCHESTRATOR_LANE, type RunRequest, type VoltEvent } from "../shared/events.js";
import { scopeBrief, scopeUsesKnowledge } from "../shared/scope.js";
import { PCF_GUIDE } from "./pcf.js";
import { EXAMPLES_GUIDE } from "./financeExamples.js";
import { PartialStreamError, ProviderError, runResponsesLoop } from "./responsesLoop.js";
import { runChatCompletionsLoop } from "./chatCompletionsLoop.js";
import { recordFailure, leadModel, providerOf, specialistModel, type Engine } from "./providers.js";
import { toChatMessages, toResponsesItems } from "./providerMessages.js";
import { estimateCost, higher, highStakes, modelFor, scopeOpusReason, specialistOpusReason, routingEnabled, ruleRoute, tierForStep, tierName, triage, type Route, type Tier } from "./router.js";

export type Emit = (e: VoltEvent) => void;

/** A run request after the server has resolved its template. */
export interface RunInput extends RunRequest {
  template?: { id: string; name: string; guide: string };
}

/** Whether the knowledge base is used: the review screen's explicit choice, otherwise the request's words or the chat's scope. */
export const usesKnowledge = (req: RunRequest): boolean =>
  req.knowledge ?? (asksForKnowledge(req.projectId, req.prompt) || scopeUsesKnowledge(req.scope));

/** The user's request, with its attached files, the chat's scope answers and the selected template's formatting guide. */
/** The banking console's context line; the generic console sends none, so its answers stay industry independent. */
export const BANKING_CONTEXT = "\n\nContext: this ask comes from Industry solutions > Banking > Data lineage. Answer for a bank, using the banking knowledge pack: its products, business and accounting events, GL and finance information model. Query the warehouse only if the ask needs figures.";

export function withTemplate(req: RunInput, text = req.prompt): string {
  const scope = req.scope ? scopeBrief(req.scope) : "";
  const files = `${attachmentsBlock(req.attachments)}${scope ? `\n\n${scope}` : ""}${memoryBlock(req.projectId)}${usesKnowledge(req) ? knowledgeNote(req.projectId) : ""}${req.industry === "banking" ? BANKING_CONTEXT : ""}`;
  if (!req.template) return `${text}${files}`;
  return `${text}${files}

---
Formatting template: "${req.template.name}" (template id ${req.template.id}). Any deliverable you write or specify must follow this formatting guide.

${req.template.guide}`;
}
type Effort = "low" | "medium" | "high" | "xhigh" | "max";

/** The Opus-tier model: the lead on client deliverables, and every step when VOLT_ROUTING=off (see router.ts). */
export const MODEL = modelFor("opus");
const ORCHESTRATOR_EFFORT = (process.env.VOLT_ORCHESTRATOR_EFFORT ?? "medium") as Effort;
const SPECIALIST_EFFORT = (process.env.VOLT_SPECIALIST_EFFORT ?? "medium") as Effort;
/**
 * Live web research, on by default: on Claude the API's own web_search and web_fetch run server-side (each
 * search is billed, USD 10 per 1,000, on top of tokens); on Mistral-hosted models the platform's built-in
 * web_search does (VOLT_WEB_RESEARCH=off turns it off for both).
 */
const WEB_RESEARCH = (process.env.VOLT_WEB_RESEARCH ?? "on") === "on";
/** Web research for one run: the server setting, unless the prompt review screen switched it off for this request. */
export const webForRun = (req: RunRequest): boolean => WEB_RESEARCH && req.web !== false;
/** Searches one run may make across all its agents before the agents are told to stop searching. A soft cap: a model turn already under way can overshoot it by a few. */
export const MAX_WEB_SEARCHES = Number(process.env.VOLT_WEB_MAX_SEARCHES) > 0 ? Number(process.env.VOLT_WEB_MAX_SEARCHES) : 20;
const WEB_TOOLS = [
  { type: "web_search_20260209", name: "web_search", max_uses: 5 },
  { type: "web_fetch_20260209", name: "web_fetch", max_uses: 5, citations: { enabled: true }, max_content_tokens: 20000 },
] as unknown as Anthropic.Beta.BetaTool[];
const USE_FALLBACKS = (process.env.VOLT_FALLBACKS ?? "on") !== "off";
/** Model turns per agent. A full chart-of-accounts run (load, map, diagnose, design, check, propose, map, report) needs more than a chat answer. */
const MAX_TURNS = Number(process.env.VOLT_MAX_TURNS) > 0 ? Number(process.env.VOLT_MAX_TURNS) : 40;
const MAX_CONSULT_CHARS = 24_000;
/** Characters of specialist output the workflow synthesis may read in total; each phase gets an equal share. */
const SYNTHESIS_CHARS = Number(process.env.VOLT_SYNTHESIS_CHARS) > 0 ? Number(process.env.VOLT_SYNTHESIS_CHARS) : 60_000;
/** Specialists a single run may consult. Each one is a full model run, so this bounds the time and the cost. */
export const MAX_CONSULTS = Number(process.env.VOLT_MAX_CONSULTS) > 0 ? Number(process.env.VOLT_MAX_CONSULTS) : 6;

interface Session {
  id: string;
  /** Conversation with the lead agent (Rudra, or the directly-addressed agent). */
  messages: Anthropic.Beta.BetaMessageParam[];
  agentId?: string;
  /** The lead's model tier so far: follow-ups only move up, so the conversation keeps its cache and reasoning. */
  leadTier?: Tier;
  /** True while a run is using this conversation; a second run on it is refused (see /api/run). */
  busy?: boolean;
  /** The last request this conversation ran (after any follow-up was resolved), for "run again" and "same but ...". */
  last?: { prompt: string; attachments?: Attachment[] };
  lastUsed: number;
}

const SESSION_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_SESSIONS = 500;
const sessions = new Map<string, Session>();

let client: Anthropic | null = null;
function getClient() {
  client ??= new Anthropic();
  return client;
}

// ── Prompts ──────────────────────────────────────────────────────────────────

function rosterText(catalog: Catalog): string {
  const byLayer = new Map<string, AgentDef[]>();
  for (const a of catalog.agents) byLayer.set(a.layer, [...(byLayer.get(a.layer) ?? []), a]);
  return [...byLayer.entries()]
    .map(([layer, agents]) => `### ${layer}\n` + agents.map((a) => `- ${a.id}: ${a.description}`).join("\n"))
    .join("\n\n");
}

function orchestratorSystem(catalog: Catalog,request=""): string {
  const rudra = catalog.agentById.get("rudra");
  const workflows = catalog.workflows
    .map((w) => `- ${w.id}: ${w.name} - ${w.description} Phases: ${w.phases.map((p) => p.name).join(" → ")}`)
    .join("\n");
  return `${rudra?.systemPrompt ?? "You are Rudra, VOLT's master orchestrator and consulting partner."}

## How you work in this console
You lead a bench of VOLT specialist agents. For any request that spans more than one domain, or needs depth you would otherwise approximate:
1. Decide which workstreams the request really needs. Use find_agents when the right specialist is not obvious from the roster below.
2. Delegate with consult_agent. Give each specialist a self-contained brief (client context, the precise question, the deliverable you need back). Put independent consults in the same turn so they run in parallel. For a client deliverable consult three to six specialists, one per workstream that matters, in parallel in the same turn, so the answer has the depth of a team.
3. Use find_skills then load_skill when a VOLT method or reference pack would sharpen the answer. For growing a business, product or service on Instagram or social media, or for social media business ideas, load_skill insta-agent and follow it as Insta_Agent. For questions about service offerings, which VOLT agents serve them, or which agents and skills are missing, use service_catalogue. For any finance, regulatory or management report (a statement, close or flux, ECL or CSM roll-forward, LCR or NSFR, a management pack, or what reports a bank or insurer produces), load_skill finance-report-builder and use report_inventory and build_report. ${EXAMPLES_GUIDE}
4. Never do finance arithmetic in your head: benchmarks, maturity scores, NPV/IRR and value cases come from the apqc_benchmark, score_maturity, appraise_investment and build_value_case tools. ${PCF_GUIDE}
5. Synthesise. The user reads your final answer, not the specialists' raw output: reconcile disagreements, keep what is decision-relevant, and write it as the firm's own work (no references to the specialists).

Write the final answer as an executive-grade consulting deliverable in Markdown: a one-paragraph answer first, then structured sections and tables. Where a picture clarifies an architecture, process, roadmap or prioritisation, include Mermaid diagrams (up to four) in \`\`\`mermaid code blocks (flowchart, gantt, quadrantChart or pie; short plain labels, no styling); the console draws them and carries them into downloads. The console's data tools are real and reachable from this chat: VOLT Ledger tools, the model schema and live web search. Call them for the figures a question needs instead of claiming you cannot reach the data. Never open an answer with an inability statement - no "I cannot access", "I don't have access to", "I can't retrieve" or the like; open with the answer itself. When a figure or system genuinely is out of reach, give what the tools returned first and name the specific gap afterwards, with what would close it. State assumptions and data gaps plainly instead of inventing client facts. If a simple question needs no delegation, answer it directly.

${CHAT_FORMAT}
${CLIENT_OUTPUT}

${leadDeliverableGuide(undefined,wantsLongReport(request),needsViews(/\b(deck|slides?|presentation)\b/i.test(request)?"deck":"doc",request))}
${deliverablePatternGuide(request)}
${ledgerEnabled() ? `\n${GOAL_GUIDE}\n\n${LEDGER_GUIDE}\n` : ""}
When a request matches one of the VOLT workflows below, mention it by name so the user can launch it as a full multi-phase run.

## VOLT workflows
${workflows}

## VOLT agent roster (id: remit)
${rosterText(catalog)}`;
}

function specialistSystem(catalog: Catalog, agent: AgentDef, request=""): string {
  const shipped = agent.skills.filter((s) => catalog.skillById.has(s));
  return `${agent.systemPrompt}

## Working inside VOLT
You are the ${agent.name} agent (${agent.layer}). ${agent.description}
You have been brought in on a workstream. Answer the brief with a practitioner-grade deliverable in Markdown, typically 700 to 1,000 words, at the depth of a senior practitioner's client workpaper: quantified findings with the arithmetic, options with their trade-offs, risks with mitigations, assumptions and data gaps, and at least two exhibits (tables with a Source line). You may add up to two short Mermaid diagrams (flowchart, gantt, quadrantChart or pie) in \`\`\`mermaid blocks when they clarify a flow or a plan. Lead with the answer. Be explicit about assumptions, risks and the data you would need to firm up the view.

${CHAT_FORMAT}
${CLIENT_OUTPUT}
${deliverablePatternGuide(request)}
Use tools for numbers (apqc_benchmark, score_maturity, appraise_investment, build_value_case) and the Skill Finder (find_skills, load_skill) for VOLT method packs.\n${PCF_GUIDE}${shipped.length ? `\nYour registered VOLT skills: ${shipped.join(", ")}.` : ""}${specialistDeliverableGuide() ? `\n\n${specialistDeliverableGuide()}` : ""}`;
}

// ── Streaming tool loop ──────────────────────────────────────────────────────

interface LoopOptions {
  catalog: Catalog;
  lane: string;
  system: string;
  messages: Anthropic.Beta.BetaMessageParam[];
  tools: ToolName[];
  /** The model this agent runs on, chosen by the router. */
  model: string;
  effort: Effort;
  emit: Emit;
  signal: AbortSignal;
  /** The run's source register: tool results are recorded in it and cited by key. */
  registry: SourceRegistry;
  /** Offer the VOLT Ledger tools (lead only, and only when the ledger service is configured). */
  ledger?: boolean;
  /** The tier for specialists this agent consults (Opus for high-stakes finance work or the Opus switch). */
  specialistTier?: Tier;
  /** Offer AnimationChart (lead only, when ANIMATIONCHART_API_KEY is set and the request asks for animation). */
  animation?: boolean;
}

/**
 * Runs one agent to completion. Mutates `messages` (appending every assistant
 * turn and tool result) and returns the agent's final text.
 */
async function runAgentLoop(opts: LoopOptions): Promise<string> {
  if (providerOf(opts.model) !== "anthropic") return runOtherProvider(opts);
  const { catalog, lane, emit, signal, messages } = opts;
  // Haiku has neither progress-update thinking nor server-side fallbacks.
  const haiku = opts.model.includes("haiku");
  const fallbacks = USE_FALLBACKS && !haiku;
  const betas: Anthropic.Beta.AnthropicBeta[] = haiku ? [] : ["thinking-display-updates-2026-08-18"];
  if (fallbacks) betas.push("server-side-fallback-2026-07-01");
  let finalText = "";
  let jsonRetries = 0;
  // AnimationChart for this agent; switched off for the rest of the run if the server fails.
  let animation = Boolean(opts.animation) && animationChartEnabled();
  if (!animation) stripMcpBlocks(messages);

  for (let turn = 0; turn <= MAX_TURNS; turn++) {
    // The last turn has no tools: the agent writes its answer from what it has instead of stopping mid-way.
    const wrapUp = turn === MAX_TURNS;
    if (wrapUp) emit({ type: "status", lane, text: `Reached ${MAX_TURNS} turns; writing the answer from the results so far` });
    const mcp = animation ? animationChartParams() : null;
    const system = `${opts.system}${opts.registry.web ? `\n\n${WEB_RESEARCH_GUIDE}` : ""}${mcp ? `\n\n${ANIMATION_GUIDE}` : ""}`;
    const stream = getClient().beta.messages.stream(
      {
        model: opts.model,
        max_tokens: 64000,
        system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
        messages,
        tools: [...toolDefs(opts.tools), ...(opts.registry.knowledgeProject ? [knowledgeToolDef()] : []), ...(opts.ledger && ledgerEnabled() ? [...goalToolDefs(), ...ledgerToolDefs()] : []), ...(opts.registry.web ? WEB_TOOLS : []), ...(mcp ? mcp.tools : [])],
        ...(mcp ? { mcp_servers: mcp.mcp_servers } : {}),
        ...(wrapUp ? { tool_choice: { type: "none" as const } } : {}),
        thinking: haiku ? { type: "adaptive" } : { type: "adaptive", display: "updates" },
        output_config: { effort: opts.effort },
        betas: mcp ? [...betas, MCP_BETA] : betas,
        ...(fallbacks ? { fallbacks: "default" as const } : {}),
      },
      { signal },
    );

    let thinkingBuf = "";
    // Web citations on the text block being streamed, and the source keys added after each cited block (by block index).
    let citations: unknown[] = [];
    const keySuffix = new Map<number, string>();
    try {
      for await (const ev of stream) {
        if (ev.type === "content_block_start") {
          if (ev.content_block.type === "mcp_tool_use") emit({ type: "status", lane, text: `AnimationChart: ${ev.content_block.name}` });
          if (ev.content_block.type === "mcp_tool_result" && ev.content_block.is_error) emit({ type: "status", lane, text: "AnimationChart tool failed; the agent falls back to VOLT's own charts" });
          if (ev.content_block.type === "thinking") thinkingBuf = "";
          if (ev.content_block.type === "text") citations = [];
          if (ev.content_block.type === "fallback") {
            emit({ type: "fallback", lane, from: ev.content_block.from.model, to: ev.content_block.to.model });
          }
          // Search and fetch results arrive whole: record their pages before the text that cites them streams.
          if (opts.registry.web) for (const record of registerWebBlock(ev.content_block, opts.registry)) emit({ type: "source", record });
        } else if (ev.type === "content_block_delta") {
          if (ev.delta.type === "text_delta") emit({ type: "text_delta", lane, text: ev.delta.text });
          else if (ev.delta.type === "thinking_delta") thinkingBuf += ev.delta.thinking;
          else if (ev.delta.type === "citations_delta") citations.push(ev.delta.citation);
        } else if (ev.type === "content_block_stop") {
          if (thinkingBuf.trim()) {
            // With display "updates", non-empty thinking blocks are short progress notes.
            emit({ type: "status", lane, text: thinkingBuf.trim() });
            thinkingBuf = "";
          }
          if (citations.length) {
            const keys = webCitationKeys(citations, opts.registry);
            if (keys.length) {
              const suffix = ` ${keys.map((k) => `[${k}]`).join(" ")}`;
              keySuffix.set(ev.index, suffix);
              emit({ type: "text_delta", lane, text: suffix });
            }
            citations = [];
          }
        }
      }
    } catch (err) {
      // AnimationChart unreachable or the key refused: rerun the turn without it, on VOLT's own charts.
      if (!animation || !(err instanceof Anthropic.APIError) || signal.aborted) throw err;
      animation = false;
      stripMcpBlocks(messages);
      emit({ type: "status", lane, text: `AnimationChart unavailable (${err.status ?? "error"}); using VOLT's own charts` });
      continue;
    }

    let message: Anthropic.Beta.BetaMessage;
    try {
      message = await stream.finalMessage();
      jsonRetries = 0;
    } catch (err) {
      // Only an unparseable streamed tool input is retried; API errors propagate.
      if (err instanceof Anthropic.APIError || signal.aborted || jsonRetries++ >= 2) throw err;
      emit({ type: "status", lane, text: "Re-issuing turn after a malformed tool input" });
      continue;
    }

    // message.model is the model that served the turn (a fallback can change it).
    const counts = {
      inputTokens: message.usage.input_tokens,
      outputTokens: message.usage.output_tokens,
      cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
      cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0,
    };
    const served = message.model || opts.model;
    emit({ type: "usage", lane, ...counts, model: served, costUsd: estimateCost(served, counts) });

    if (message.stop_reason === "refusal") {
      emit({ type: "error", lane, message: "The model declined this request." });
      return finalText;
    }

    let searchCapNote = "";
    if (opts.registry.web) {
      const before = opts.registry.webSearches;
      opts.registry.webSearches += message.usage.server_tool_use?.web_search_requests ?? 0;
      if (before < MAX_WEB_SEARCHES && opts.registry.webSearches >= MAX_WEB_SEARCHES) {
        emit({ type: "status", lane, text: `Web research: ${opts.registry.webSearches} searches, the cap for this run; the agents stop searching now` });
        searchCapNote = `The web search budget for this run (${MAX_WEB_SEARCHES} searches) is spent. Do not call web_search again; work from the pages already retrieved.`;
      }
    }

    // The history keeps the API's blocks unchanged; only the answer text carries the source keys added for web citations.
    const content = echoableContent(message.content);
    messages.push({ role: "assistant", content });
    finalText = message.content.map((b, i) => (b.type === "text" ? b.text + (keySuffix.get(i) ?? "") : "")).join("");

    if (message.stop_reason === "pause_turn") continue;
    const toolUses = content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    if (toolUses.length === 0) return finalText;
    if (message.stop_reason === "max_tokens") {
      emit({ type: "error", lane, message: "Response hit max_tokens mid tool call; stopping this agent." });
      messages.pop();
      return finalText;
    }

    // Execute every tool call of this turn concurrently; reply with all results in one message.
    const results = await Promise.all(toolUses.map((tu) => executeTool(catalog, lane, tu, emit, signal, opts.registry, opts.specialistTier)));
    // G7 judges a stated figure against what the tools actually returned, so the result text is kept for the review pass.
    for (const r of results) opts.registry.toolText.push(typeof r.content === "string" ? r.content : JSON.stringify(r.content ?? ""));
    messages.push({ role: "user", content: searchCapNote ? [...results, { type: "text", text: searchCapNote }] : results });
  }
  emit({ type: "error", lane, message: `Stopped after ${MAX_TURNS} turns.` });
  return finalText;
}

/**
 * An agent on GPT, Grok or a Mistral-hosted model. A specialist's brief is a single message; a lead or
 * synthesis run carries its whole Anthropic-format conversation, converted to the provider's shape
 * (providerMessages.ts). If the provider refuses before any text appears (bad key, retired model id),
 * the step reruns on Claude and the model is skipped for the rest of the process, so a wrong id never
 * fails a run.
 */
async function runOtherProvider(opts: LoopOptions): Promise<string> {
  const { catalog, lane, emit, signal, messages } = opts;
  const first = messages[0]?.content;
  const brief = typeof first === "string" ? first : (first ?? []).map((b) => (b.type === "text" ? b.text : "")).join("\n");
  const tools = [
    ...toolDefs(opts.tools),
    ...(opts.registry.knowledgeProject ? [knowledgeToolDef()] : []),
    // Lead parity: the ledger and goal tools the Claude loop offers when the service is configured.
    ...(opts.ledger && ledgerEnabled() ? [...goalToolDefs(), ...ledgerToolDefs()] : []),
  ];
  const multiTurn = messages.length > 1 || (messages.length === 1 && typeof first !== "string" && (first as Anthropic.Beta.BetaContentBlock[]).some((b) => b.type !== "text"));
  const mistral = providerOf(opts.model) === "mistral";
  // Live search on the Mistral path: the platform's built-in web_search, off once the run's cap is spent.
  const webSearch = opts.registry.web && mistral && opts.registry.webSearches < MAX_WEB_SEARCHES;
  emit({ type: "status", lane, text: `Running on ${opts.model}` });
  try {
    const loop = {
      model: opts.model,
      system: `${opts.system}${webSearch ? `\n\n${MISTRAL_WEB_GUIDE}` : ""}`,
      input: brief,
      ...(multiTurn
        ? mistral
          ? { history: toChatMessages(messages as Anthropic.Beta.BetaMessageParam[]) }
          : { items: toResponsesItems(messages as Anthropic.Beta.BetaMessageParam[]) }
        : {}),
      tools,
      webSearch,
      onWebCitations: (urls: string[]) => {
        opts.registry.webSearches += 1;
        for (const record of registerMistralCitations(urls, opts.registry)) emit({ type: "source", record });
      },
      maxTurns: MAX_TURNS,
      signal,
      onText: (t: string) => emit({ type: "text_delta", lane, text: t }),
      onUsage: (u: { inputTokens: number; outputTokens: number; cacheReadTokens: number; reasoningTokens?: number }) => {
        const { reasoningTokens, ...counts } = u;
        emit({ type: "usage", lane, ...counts, model: opts.model, costUsd: estimateCost(opts.model, counts) });
        if (reasoningTokens) emit({ type: "status", lane, text: `${opts.model}: ${counts.inputTokens} in, ${counts.cacheReadTokens} cached, ${counts.outputTokens} out (${reasoningTokens} reasoning)` });
      },
      execute: async (c: { id: string; name: string; input: unknown }) => {
        const r = await executeTool(catalog, lane, { type: "tool_use", id: c.id, name: c.name, input: c.input } as Anthropic.Beta.BetaToolUseBlock, emit, signal, opts.registry, opts.specialistTier);
        return { content: typeof r.content === "string" ? r.content : JSON.stringify(r.content), isError: r.is_error };
      },
    };
    // Mistral La Plateforme (Mistral, Zai GLM, DeepSeek models) speaks chat completions, not the Responses API.
    const text = providerOf(opts.model) === "mistral"
      ? await runChatCompletionsLoop(loop)
      : await runResponsesLoop({ ...loop, effort: opts.effort });
    messages.push({ role: "assistant", content: [{ type: "text", text }] });
    return text;
  } catch (err) {
    if (signal.aborted || !(err instanceof ProviderError)) throw err;
    // 401/403/404 and a retired model id: skipped for the process. 429 and 5xx: skipped for 60 seconds.
    const kind = recordFailure(opts.model, err.status, err.message);
    const fallbackModel = modelFor("sonnet");
    if (err instanceof PartialStreamError) {
      // The stream died after text reached the screen: Claude continues from that text, so the answer is never cut short.
      emit({ type: "status", lane, text: `${opts.model} stopped mid-answer (${err.message.slice(0, 120)}); Claude is continuing from where it stopped` });
      const partial = err.partial.trimEnd();
      const seeded: Anthropic.Beta.BetaMessageParam[] = [
        { role: "user", content: brief },
        { role: "assistant", content: [{ type: "text", text: partial }] },
        { role: "user", content: "Your answer above was cut off by a connection error. Continue exactly where it stops: do not repeat or summarise what is already written, and finish the answer, including every section the brief asked for." },
      ];
      const rest = await runAgentLoop({ ...opts, model: fallbackModel, messages: seeded });
      messages.push({ role: "assistant", content: [{ type: "text", text: partial + rest }] });
      return partial + rest;
    }
    if (kind === null && ![400].includes(err.status)) throw err;
    emit({ type: "status", lane, text: `${opts.model} ${kind === "cooldown" ? "is busy (cooling down for 60 seconds)" : "was refused"} (${err.message.slice(0, 120)}); running this step on Claude instead` });
    return runAgentLoop({ ...opts, model: fallbackModel });
  }
}

/**
 * After a mid-output fallback, blocks before the last `fallback` marker other
 * than text are not echoed back (and their tool calls are never executed).
 */
function echoableContent(content: Anthropic.Beta.BetaContentBlock[]): Anthropic.Beta.BetaContentBlockParam[] {
  const lastFallback = content.map((b) => b.type).lastIndexOf("fallback");
  if (lastFallback < 0) return content as Anthropic.Beta.BetaContentBlockParam[];
  return [
    ...content.slice(0, lastFallback).filter((b) => b.type === "text"),
    ...content.slice(lastFallback + 1),
  ] as Anthropic.Beta.BetaContentBlockParam[];
}

async function executeTool(
  catalog: Catalog,
  lane: string,
  tu: Anthropic.Beta.BetaToolUseBlock,
  emit: Emit,
  signal: AbortSignal,
  registry: SourceRegistry,
  specialistTier?: Tier,
): Promise<Anthropic.Beta.BetaToolResultBlockParam> {
  const name = tu.name as ToolName;
  emit({ type: "tool_call", lane, callId: tu.id, name, input: tu.input });
  const fail = (error: string): Anthropic.Beta.BetaToolResultBlockParam => {
    emit({ type: "tool_result", lane, callId: tu.id, name, summary: error, isError: true });
    return { type: "tool_result", tool_use_id: tu.id, is_error: true, content: error };
  };

  if (tu.name === PLAN_TOOL) {
    if (lane !== ORCHESTRATOR_LANE || !ledgerEnabled()) return fail(`Unknown tool '${tu.name}'`);
    const r = planGoal(tu.input);
    if (!r.ok) return fail(r.error);
    const { goals, ask, next } = r.plan;
    emit({ type: "tool_result", lane, callId: tu.id, name, summary: `${goals.map((g) => g.goal).join(" + ")}: ${next === "ask" ? `${ask.length} input(s) to ask for` : "ready to run"}` });
    return { type: "tool_result", tool_use_id: tu.id, content: JSON.stringify(r.plan) };
  }

  if (tu.name === KNOWLEDGE_TOOL) {
    if (!registry.knowledgeProject) return fail(`Unknown tool '${tu.name}'`);
    const r = runKnowledgeTool(registry.knowledgeProject, tu.input, registry);
    if (!r.ok) return fail(r.error);
    for (const record of r.added) emit({ type: "source", record });
    emit({ type: "tool_result", lane, callId: tu.id, name, summary: r.summary });
    return { type: "tool_result", tool_use_id: tu.id, content: r.reply };
  }

  if (isLedgerTool(tu.name)) {
    // Ledger tools are offered to the lead only; a specialist naming one is refused.
    if (lane !== ORCHESTRATOR_LANE) return fail(`Unknown tool '${tu.name}'`);
    const r = await runLedgerTool(tu.name, tu.input, registry, signal);
    if (!r.ok) return fail(r.error);
    if (r.newSource) emit({ type: "source", record: r.newSource });
    emit({ type: "tool_result", lane, callId: tu.id, name, summary: r.summary, data: r.envelope.display });
    return { type: "tool_result", tool_use_id: tu.id, is_error: r.envelope.status !== "ok", content: r.content };
  }

  const schema = schemas[name];
  if (!schema) return fail(`Unknown tool '${tu.name}'`);
  // Eager input streaming means the server no longer validates inputs: do it here.
  const parsed = schema.safeParse(tu.input);
  if (!parsed.success) return fail(`Invalid input for ${name}: ${parsed.error.message}`);

  if (name === "consult_agent") {
    const { agent_id, brief } = parsed.data as { agent_id: string; brief: string };
    const agent = catalog.agentById.get(agent_id);
    if (!agent) return fail(`Unknown agent '${agent_id}'. Use find_agents to look it up.`);
    if (registry.consults >= MAX_CONSULTS) return fail(`Consult limit reached (${MAX_CONSULTS} specialists per run). Do not consult more: write the answer from the work you already have.`);
    registry.consults++;
    try {
      const text = await runSpecialist(catalog, agent, brief, tu.id, lane, emit, signal, registry, specialistTier);
      emit({ type: "tool_result", lane, callId: tu.id, name, summary: `${agent.name} delivered ${text.length.toLocaleString()} chars` });
      return { type: "tool_result", tool_use_id: tu.id, content: `## ${agent.name} (${agent.layer})\n\n${text.slice(0, MAX_CONSULT_CHARS)}` };
    } catch (err) {
      if (signal.aborted) throw err;
      return fail(`${agent.name} failed: ${errorMessage(err)}`);
    }
  }

  const r = await runConsoleTool(catalog, name, parsed.data, registry.sources);
  if (!r.ok) return fail(r.error);
  emit({ type: "tool_result", lane, callId: tu.id, name, summary: r.summary, data: name === "load_skill" || name === "get_template" ? undefined : r.data });
  const body = r.reply ?? (typeof r.data === "string" ? r.data : JSON.stringify(r.data));
  // Evidence is cited by key: record the result and tell the model its key.
  const src = sourceForTool(name, parsed.data);
  if (!src) return { type: "tool_result", tool_use_id: tu.id, content: body };
  const { record, isNew } = registry.add(src);
  if (isNew) emit({ type: "source", record });
  return { type: "tool_result", tool_use_id: tu.id, content: `${body}\n\n[Source key: ${record.key}] Cite this result as [${record.key}].` };
}

/** The specialist's model after the engine choice; logs which one when it is not Claude. */
function pickModel(registry: SourceRegistry, brief: string, claude: string, guard: boolean, emit: Emit, lane: string): string {
  const { model, why } = specialistModel(registry.engine, brief, claude, guard);
  if (model !== claude) emit({ type: "status", lane, text: `Engine: ${why} (${model})` });
  return model;
}

async function runSpecialist(
  catalog: Catalog,
  agent: AgentDef,
  brief: string,
  lane: string,
  parentLane: string,
  emit: Emit,
  signal: AbortSignal,
  registry: SourceRegistry,
  tier: Tier = tierForStep("specialist"),
): Promise<string> {
  emit({ type: "agent_start", lane, parentLane, agentId: agent.id, name: agent.name, layer: agent.layer, icon: agent.icon, brief });
  const guard = highStakes(brief) || registry.turnOpus || tier === "opus";
  try {
    const text = await runAgentLoop({
      catalog,
      lane,
      system: specialistSystem(catalog, agent,brief),
      messages: [{ role: "user", content: brief }],
      tools: CONSULTED_TOOLS,
      // A brief in high-stakes finance work runs on Opus even when the lead's run was routed lower.
      // The engine selector can move the other briefs to GPT, Grok or a Mistral-hosted model; an explicit
      // engine moves high-stakes work too, while Claude and auto keep it on Opus.
      // The guard is this turn's (the brief's wording, or the turn's scope or Opus switch), never the session lead's tier.
      model: pickModel(registry, brief, modelFor(guard ? "opus" : tier), guard, emit, lane),
      effort: SPECIALIST_EFFORT,
      emit,
      signal,
      registry,
    });
    emit({ type: "agent_end", lane, agentId: agent.id, ok: true });
    return text;
  } catch (err) {
    emit({ type: "agent_end", lane, agentId: agent.id, ok: false });
    throw err;
  }
}

// ── Run kinds ────────────────────────────────────────────────────────────────

/**
 * Returns the conversation for a server-issued id. Ids are never chosen by the client: an unknown or missing
 * id starts a new session with a fresh random id. Idle sessions expire and the store is capped.
 */
export function getSession(id?: string): Session {
  const now = Date.now();
  for (const [key, s] of sessions) if (!s.busy && now - s.lastUsed > SESSION_TTL_MS) sessions.delete(key);
  const existing = id ? sessions.get(id) : undefined;
  if (existing) {
    existing.lastUsed = now;
    return existing;
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldest = [...sessions.values()].find((s) => !s.busy);
    if (!oldest) break;
    sessions.delete(oldest.id);
  }
  const s: Session = { id: crypto.randomUUID(), messages: [], lastUsed: now };
  sessions.set(s.id, s);
  return s;
}

/**
 * A follow-up ("run again", "redo", "same but for Q3") runs the previous request, with its files. When the server no
 * longer holds the conversation (restart, deploy, dropped stream, chat reopened), it is rebuilt from the chat's earlier
 * turns: their text goes in as context and the previous files are read again from the uploads library.
 */
export function resolveFollowUp(input: RunInput, session: Session, emit: Emit): { req: RunInput; earlier: string } {
  const fresh = session.messages.length === 0;
  const prior = fresh ? lastRequest(input.history) : undefined;
  const previous = session.last ?? (prior && { prompt: prior.prompt, attachments: reattach(prior.attachments) });
  const prompt = followUpPrompt(input.prompt, previous?.prompt);
  let req = input;
  if (prompt) {
    // A live conversation already holds the earlier files; a rebuilt one gets them again.
    const attachments = input.attachments?.length ? input.attachments : fresh ? previous?.attachments : undefined;
    req = { ...input, prompt, attachments };
    const files = attachments?.length ? `, with ${attachments.map((a) => a.name).join(", ")}` : "";
    emit({ type: "status", lane: ORCHESTRATOR_LANE, text: `Follow-up: running your previous request again${files}` });
  }
  session.last = { prompt: req.prompt, attachments: req.attachments?.length ? req.attachments : prompt ? previous?.attachments : undefined };
  return { req, earlier: fresh ? priorTurnsBlock(input.history) : "" };
}

/** Earlier files, read again from the uploads library by their upload id. Files without one are named in the context only. */
function reattach(files: { name: string; uploadId?: string }[] | undefined): Attachment[] | undefined {
  const out = (files ?? []).flatMap((f) => {
    const text = f.uploadId ? readUploadText(f.uploadId) : undefined;
    return text === undefined ? [] : [{ name: f.name, uploadId: f.uploadId, text: limitText(f.name, text).text }];
  });
  return out.length ? out : undefined;
}

/** A short reference back to an earlier turn ("and for PRD-05?", "what about those"), which a lookup cannot answer alone. */
const LEANS_ON_EARLIER = /^\s*(and|also|what about|how about|same|now)\b|\b(it|that|those|these|them|same)\b\s*\??\s*$/i;

/**
 * The data answer lane takes a plain lookup only: no deliverable, file, attachment, workflow, Opus switch,
 * non-Claude engine, or follow-up that depends on the earlier turn.
 */
export function dataLaneFits(req: RunInput, earlier: string, inConversation: boolean): boolean {
  if (!dataLaneEnabled() || earlier || req.workflowId || req.opus || req.attachments?.length || req.template) return false;
  if (req.engine && req.engine !== "auto" && req.engine !== "claude") return false;
  const p = req.prompt.trim();
  if (!p || p.length > 400 || p.startsWith("/")) return false;
  if (quickAsk(p) || wantsDeliverable(p)) return false;
  return !(inConversation && LEANS_ON_EARLIER.test(p));
}

export async function runLive(catalog: Catalog, raw: RunInput, session: Session, emit: Emit, signal: AbortSignal) {
  const { req: input, earlier } = raw.workflowId ? { req: raw, earlier: "" } : resolveFollowUp(raw, session, emit);
  const registry = new SourceRegistry(input.prompt);
  registry.engine = input.engine;
  registry.web = webForRun(input);
  // Decided on this turn alone; the session's lead tier (which only moves up) plays no part.
  registry.turnOpus = specialistOpusReason(input) !== null;
  // The knowledge base is used only when the request asks for it; otherwise sources come from the tools and the web.
  if (input.projectId && usesKnowledge(input)) registry.knowledgeProject = input.projectId;
  // Each attached file is client data in the source register, so the answer can cite it.
  const req: RunInput = { ...input, attachments: registerAttachments(registry, input.attachments) };
  emit({ type: "research", tier: registry.tier });
  for (const record of registry.sources) emit({ type: "source", record });
  if (req.workflowId) {
    const wf = catalog.workflowById.get(req.workflowId);
    if (!wf) throw new Error(`Unknown workflow '${req.workflowId}'`);
    await runWorkflow(catalog, wf, req, session, emit, signal, registry);
    return;
  }

  const agent = req.agentId ? catalog.agentById.get(req.agentId) : undefined;
  if (req.agentId && !agent) throw new Error(`Unknown agent '${req.agentId}'`);
  // Databricks is read only for a data question; the line shows in the run's timeline.
  const data = dataQuestion(req.prompt);
  emit({ type: "status", lane: ORCHESTRATOR_LANE, text: dataQuestionLine(data) });
  if (data.yes && (!agent || agent.id === "rudra") && dataLaneFits(req, earlier, session.messages.length > 0)) {
    const lane = await answerDataQuestion(req.prompt, signal);
    if (lane.usage) {
      const counts = { inputTokens: lane.usage.inputTokens, outputTokens: lane.usage.outputTokens, cacheReadTokens: 0 };
      emit({ type: "usage", lane: ORCHESTRATOR_LANE, ...counts, model: lane.usage.model, costUsd: lane.usage.costUsd });
    }
    // One line per data question in the host log, so the lane's hit rate and token use can be measured (no prompt text).
    console.log(`[data] lane=${lane.lane}${lane.metric ? ` metric=${lane.metric}` : ""}${lane.usage ? ` haiku_in=${lane.usage.inputTokens} haiku_out=${lane.usage.outputTokens} usd=${lane.usage.costUsd.toFixed(5)}` : ""}${lane.reason ? ` reason="${lane.reason}"` : ""}`);
    if (lane.text) {
      emit({ type: "status", lane: ORCHESTRATOR_LANE, text: lane.lane === "cache" ? `Data answer: ${lane.metric} from the answer cache, no model call` : `Data answer: ${lane.metric} from VOLT's metric set, picked by Haiku and written from a template` });
      session.messages.push({ role: "user", content: req.prompt }, { role: "assistant", content: [{ type: "text", text: lane.text }] });
      emit({ type: "text_delta", lane: ORCHESTRATOR_LANE, text: lane.text });
      return;
    }
    emit({ type: "status", lane: ORCHESTRATOR_LANE, text: `Data answer: ${lane.reason}; handing the question to the full run` });
  }
  if (agent && agent.id !== "rudra") {
    session.agentId = agent.id;
    session.messages.push({ role: "user", content: `${withTemplate(req)}${earlier}` });
    emit({ type: "agent_start", lane: ORCHESTRATOR_LANE, parentLane: "", agentId: agent.id, name: agent.name, layer: agent.layer, icon: agent.icon, brief: req.prompt });
    await runAgentLoop({
      catalog,
      lane: ORCHESTRATOR_LANE,
      system: specialistSystem(catalog, agent,req.prompt),
      messages: session.messages,
      tools: withDataTools(SPECIALIST_TOOLS, data.yes),
      model: leadModel(registry.engine, modelFor(req.opus || highStakes(req.prompt) ? "opus" : tierForStep("direct_agent"))).model,
      effort: SPECIALIST_EFFORT,
      emit,
      signal,
      registry,
    });
    emit({ type: "agent_end", lane: ORCHESTRATOR_LANE, agentId: agent.id, ok: true });
    return;
  }

  // A file or a calculation from given figures: Rudra answers alone, without the specialist bench or the partner rewrite.
  const quick = quickAsk(req.prompt);
  // A lookup or a list: answered directly, never escalated into a deliverable by the scope or the depth review.
  const direct = !quick && directAsk(req.prompt);
  if (quick) emit({ type: "status", lane: ORCHESTRATOR_LANE, text: "Quick request: building it directly with the VOLT analytics tools" });
  if (direct) emit({ type: "status", lane: ORCHESTRATOR_LANE, text: "Direct question: answering it in chat, without a full deliverable" });
  const leadTier = await routeLead(req, quick || direct, session, emit, signal);
  const guide = quick ? `\n\n${QUICK_GUIDE}` : direct ? `\n\n${DIRECT_GUIDE}` : registry.tier === "QUICK" ? "" : `\n\nInternal research depth: ${registry.tier}. Do not print the research tier in the deliverable.`;
  session.messages.push({ role: "user", content: `${withTemplate(req)}${earlier}${guide}` });
  const lead: LoopOptions = {
    catalog,
    lane: ORCHESTRATOR_LANE,
    system: orchestratorSystem(catalog,req.prompt),
    messages: session.messages,
    tools: withDataTools(quick || direct ? QUICK_TOOLS : ORCHESTRATOR_TOOLS, data.yes),
    // An explicit engine moves the lead off Claude too (with Claude as the fallback inside the loop);
    // Claude and auto keep the tier-routed Claude model.
    model: leadModel(registry.engine, modelFor(leadTier)).model,
    effort: ORCHESTRATOR_EFFORT,
    emit,
    signal,
    registry,
    ledger: true,
    animation: asksForAnimation(req.prompt),
    specialistTier: registry.turnOpus ? "opus" : tierForStep("specialist"),
  };
  const draft = await runAgentLoop(lead);
  // A quick or direct ask still gets the ledger check, but not the full-deliverable depth review.
  if (quick || direct) await reviewDraft(lead, draft, "");
  else {
    const reviewed = await reviewDraft(lead, draft, req.prompt);
    if (req.review || wantsReviewInText(req.prompt)) await builderReviewerLoop(lead, reviewed, req.prompt);
  }
}

/**
 * The builder/reviewer loop, on request. A fresh-context reviewer checks the draft against the ask; each set of gaps is
 * handed back to the lead (the builder). It stops when the reviewer passes, after MAX_HANDBACKS hand-backs, or near the time limit,
 * and says what is left, so the loop can never run on.
 */
async function builderReviewerLoop(loop: LoopOptions, first: string, ask: string) {
  let draft = first;
  for (let round = 1; round <= MAX_HANDBACKS + 1; round++) {
    if (loop.signal.aborted || !draft.trim()) return;
    const r = await independentReview(ask, draft, loop.signal);
    if (!r) {
      loop.emit({ type: "status", lane: loop.lane, text: "Independent review: the reviewer did not answer, so the draft is kept as written" });
      return;
    }
    const counts = { inputTokens: r.inputTokens, outputTokens: r.outputTokens, cacheReadTokens: 0 };
    loop.emit({ type: "usage", lane: loop.lane, ...counts, model: r.model, costUsd: estimateCost(r.model, counts) });
    if (r.verdict.pass) {
      loop.emit({ type: "status", lane: loop.lane, text: round === 1 ? "Independent review: passed" : `Independent review: passed after ${round - 1} hand-back${round === 2 ? "" : "s"}` });
      return;
    }
    if (round > MAX_HANDBACKS) {
      loop.emit({ type: "status", lane: loop.lane, text: `Independent review: stopped after ${MAX_HANDBACKS} hand-backs. Still open: ${r.verdict.gaps.join("; ")}` });
      return;
    }
    if (lateForRewrite(Date.now() - loop.registry.startedAt, runBudgetMs())) {
      loop.emit({ type: "status", lane: loop.lane, text: `Independent review: ${r.verdict.gaps.length} gap${r.verdict.gaps.length === 1 ? "" : "s"} found, but the run is near its time limit, so the draft is kept as written. Open: ${r.verdict.gaps.join("; ")}` });
      return;
    }
    loop.emit({ type: "status", lane: loop.lane, text: `Independent review: hand-back ${round} of ${MAX_HANDBACKS} (${r.verdict.gaps.length} gap${r.verdict.gaps.length === 1 ? "" : "s"})` });
    loop.emit({ type: "text_reset", lane: loop.lane });
    loop.messages.push({
      role: "user",
      content: `An independent reviewer, who did not write your draft, sent it back with these gaps:\n${r.verdict.gaps.map((g) => `- ${g}`).join("\n")}\n\nFix each one. Return only the full corrected answer, as the client will read it, with no commentary about this review.`,
    });
    draft = await runAgentLoop(loop);
  }
}

/**
 * Chooses the lead's model. A quick file or calculation goes to Sonnet without triage; anything else is classified
 * by one Haiku call (the code rule if that fails). A conversation's lead never moves down a tier.
 */
async function routeLead(req: RunInput, quick: boolean, session: Session, emit: Emit, signal: AbortSignal): Promise<Tier> {
  if (!routingEnabled()) return "opus";
  const prompt = req.prompt;
  // The Opus switch, high-stakes finance work and a scope asking for a file or Deep depth skip triage: they run on Opus.
  const scoped = scopeOpusReason(req.scope);
  const forced: Route | null = req.opus
    ? { tier: "opus", reason: "the Opus switch is on", by: "rule" }
    : highStakes(prompt)
      ? { tier: "opus", reason: "high-stakes finance work (CoA, GAAP, business case or consolidation)", by: "rule" }
      : scoped
        ? { tier: "opus", reason: scoped, by: "rule" }
        : quick
        ? { tier: tierForStep("quick"), reason: "a quick file, calculation or direct question", by: "rule" }
        : null;
  const { route, usage } = forced ? { route: forced, usage: undefined } : await triage(prompt, ruleRoute(wantsDeliverable(prompt)), signal);
  if (usage) {
    const counts = { inputTokens: usage.inputTokens, outputTokens: usage.outputTokens, cacheReadTokens: 0 };
    emit({ type: "usage", lane: ORCHESTRATOR_LANE, ...counts, model: usage.model, costUsd: estimateCost(usage.model, counts) });
  }
  const tier = higher(session.leadTier, route.tier);
  session.leadTier = tier;
  const kept = tier !== route.tier ? `; kept on ${tierName(tier)} for this conversation` : "";
  const how = route.by === "triage" ? "Haiku triage" : "routing rule";
  const specialists = specialistOpusReason(req) ? "Opus" : `${tierName(tierForStep("specialist"))} (Opus for high-stakes finance briefs)`;
  emit({ type: "status", lane: ORCHESTRATOR_LANE, text: `Model: ${tierName(route.tier)} for the lead (${how}: ${route.reason})${kept}. Specialists run on ${specialists}.` });
  return tier;
}

/**
 * The partner-review pass: when the lead agent's draft of a client deliverable falls short of the depth standard,
 * it is sent back once with the specific gaps, and the screen replaces the draft with the rewrite.
 */
async function reviewDraft(loop: LoopOptions, draft: string, prompt: string, always = false, coverageGaps: string[] = []): Promise<string> {
  if (loop.signal.aborted || !draft.trim()) return draft;
  // G7: a figure in a sentence that cites a VOLT Ledger result must appear in that result's evidence.
  const ledger = loop.ledger ? await checkLedgerFigures(draft, loop.registry, loop.signal) : null;
  const ledgerGap = ledger?.unsupported.length
    ? `${ledger.unsupported.length} figure${ledger.unsupported.length === 1 ? "" : "s"} in sentences citing VOLT Ledger results do not appear in those results (${ledger.unsupported.slice(0, 8).join(", ")}). Quote ledger figures exactly as the display values, or call the ledger tool that computes them; never calculate or round them yourself`
    : null;
  if (ledger) loop.emit({ type: "status", lane: loop.lane, text: ledgerGap ? `Ledger check: ${ledger.unsupported.length} unsupported figure${ledger.unsupported.length === 1 ? "" : "s"} sent back for correction` : `Ledger check: every figure in ${ledger.sentences} ledger-cited sentence${ledger.sentences === 1 ? "" : "s"} traces to its evidence` });
  const deliverable = always || wantsDeliverable(prompt);
  const editorial=editorialBlocker(draft);
  if (!deliverable && !ledgerGap && !editorial) return draft;
  const depth = assessDepth(draft);
  // Three fresh-context critics in parallel: contradiction, standard of proof, redundancy. They find what the gates
  // cannot (a fluent draft that passes every mechanical check), so they run whenever a client deliverable is being written.
  const critics = deliverable ? await runCritics(prompt, draft, loop.signal) : [];
  const criticGaps = critics.flatMap((c) => c.findings.map((f) => `${c.name} critic: ${f}`));
  for (const c of critics) {
    const counts = { inputTokens: c.inputTokens, outputTokens: c.outputTokens, cacheReadTokens: 0 };
    loop.emit({ type: "usage", lane: loop.lane, ...counts, model: c.model, costUsd: estimateCost(c.model, counts) });
  }
  if (critics.length) loop.emit({ type: "status", lane: loop.lane, text: `Critics: ${criticGaps.length ? `${criticGaps.length} finding${criticGaps.length === 1 ? "" : "s"} from ${critics.length} of 3` : "no findings from 3 reviewers"}` });
  const evidence = deliverable ? gatesFor(draft, loop.registry.sources, loop.registry.tier, loop.registry.toolText.join("\n"), false).filter((g) => !g.pass) : [];
  const fitGaps=wantsLongReport(prompt)?depth.gaps:[];
  // The standing rules hold at any length: the required views on a finance transformation deck or POV, no notes
  // about how the file was made, and a real trial balance when one is asked for (2026-11-29).
  if(deliverable){
    const head=`${prompt}\n${draft.slice(0,600)}`;
    const required=[...(needsViews(/\b(deck|slides?|presentation)\b/i.test(prompt)?"deck":"doc",head)?missingViews(draft).map(v=>`it is missing ${v}`):[]),processLeak(draft),trialBalanceGap(prompt,draft)];
    for(const g of required)if(g&&!fitGaps.includes(g))fitGaps.push(g);
  }
  if(deliverable && /\b(plan|roadmap|recommendations?)\b/i.test(prompt) && !/\b(owner|accountable|responsib\w*|lead|led by)\b/i.test(draft))
    fitGaps.push("Identify the accountable role for the proposed action, or state who must assign it.");
  const report={...depth,gaps:[...fitGaps,...coverageGaps,...evidence.map(g=>g.detail),...criticGaps,...[ledgerGap,editorial].filter((s):s is string=>!!s)]};
  if (!report.gaps.length) return draft;
  // A file the user asked for is already built from this draft; a rewrite would replace the chat answer but not the file,
  // and costs minutes more.
  if (!ledgerGap && madeFile(loop.messages)) return draft;
  // A rewrite costs about two minutes, so it is kept for a draft that is too short, has fewer than two visuals, cites sources that do not exist,
  // or misquotes a ledger figure. Smaller gaps are left to the reader's review.
  if (!editorial && !ledgerGap && !fitGaps.length && !criticGaps.length && !coverageGaps.length && depth.words >= MIN_WORDS && depth.visuals >= 2 && !evidence.some((g) => g.id === "G1" || g.id === "G7")) return draft;
  if (lateForRewrite(Date.now() - loop.registry.startedAt, runBudgetMs())) {
    loop.emit({ type: "status", lane: loop.lane, text: `Partner review: ${report.gaps.length} gap${report.gaps.length === 1 ? "" : "s"} found, but the run is near its time limit, so the draft is kept as written` });
    return draft;
  }
  loop.emit({ type: "status", lane: loop.lane, text: `Partner review: strengthening the draft (${report.gaps.length} gap${report.gaps.length === 1 ? "" : "s"})` });
  loop.emit({ type: "text_reset", lane: loop.lane });
  loop.messages.push({
    role: "user",
    content: wantsLongReport(prompt) ? strengthenPrompt(report) : `Partner review: ${report.gaps.join("\n")}\nRepair only these issues. Preserve the requested format and length. Return the finished answer, not review notes.${report.gaps.some((g) => g.startsWith("it is missing")) ? `\n\nWrite each missing view in exactly this JSON shape, or it cannot be drawn:\n${VIEWS_GUIDE}` : ""}`,
  });
  return await runAgentLoop(loop);
}

/** True when the lead agent called create_file in this conversation turn (since the last user message with text). */
export function madeFile(messages: Anthropic.Beta.BetaMessageParam[]): boolean {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role === "user" && (typeof m.content === "string" || m.content.some((b) => b.type === "text"))) return false;
    if (m.role === "assistant" && Array.isArray(m.content) && m.content.some((b) => b.type === "tool_use" && (b.name === "create_file" || b.name === "build_accounting_hub" || b.name === "build_report"))) return true;
  }
  return false;
}

export function intakeFor(catalog: Catalog, workflowId: string) {
  return catalog.intake[workflowId] ?? catalog.intake["default"] ?? [];
}

function intakeText(catalog: Catalog, wf: WorkflowDef, answers: Record<string, string> = {}) {
  const lines = intakeFor(catalog, wf.id)
    .filter((q) => answers[q.key])
    .map((q) => `- ${q.question} ${answers[q.key]}`);
  return lines.length ? `\n\nEngagement intake:\n${lines.join("\n")}` : "";
}

async function runWorkflow(catalog: Catalog, wf: WorkflowDef, req: RunInput, session: Session, emit: Emit, signal: AbortSignal, registry: SourceRegistry) {
  const context = withTemplate(req, `${req.prompt}${intakeText(catalog, wf, req.intake)}`);
  const outputs: { phase: string; agent: AgentDef; text: string }[] = [];
  const phaseTier: Tier = registry.turnOpus || highStakes(context) ? "opus" : tierForStep("workflow_phase");
  if (routingEnabled()) emit({ type: "status", lane: ORCHESTRATOR_LANE, text: `Model: ${tierName(phaseTier)} for each phase, ${tierName(tierForStep("synthesis"))} for the synthesis.` });

  for (const [index, phase] of wf.phases.entries()) {
    emit({ type: "phase_start", index, name: phase.name, agents: phase.agents });
    const prior = outputs.length
      ? `\n\n## Outputs from earlier phases\n${outputs.map((o) => `### ${o.phase} — ${o.agent.name}\n${o.text.slice(0, 5000)}`).join("\n\n")}`
      : "";
    const settled = await Promise.allSettled(
      phase.agents.map(async (agentId) => {
        const agent = catalog.agentById.get(agentId);
        if (!agent) throw new Error(`Agent ${agentId} missing from registry`);
        const brief = `VOLT workflow: ${wf.name} — phase ${index + 1}/${wf.phases.length}: ${phase.name}.
Workflow purpose: ${wf.description}

Client request:
${context}${prior}

Deliver your ${phase.name} contribution from the ${agent.name} perspective. Build on earlier phases rather than repeating them.`;
        const text = await runSpecialist(catalog, agent, brief, `${wf.id}:${index}:${agentId}`, ORCHESTRATOR_LANE, emit, signal, registry, phaseTier);
        outputs.push({ phase: phase.name, agent, text });
      }),
    );
    for (const s of settled) if (s.status === "rejected" && !signal.aborted) emit({ type: "error", lane: ORCHESTRATOR_LANE, message: errorMessage(s.reason) });
    if (signal.aborted) return;
    emit({ type: "phase_end", index, name: phase.name });
  }

  // Each phase gets an equal share of the synthesis budget, and a phase that was cut says so in the prompt: a model told
  // it is reading a truncated output can name what it could not read, where a silently clipped one looks complete.
  const perPhase = Math.max(6_000, Math.floor(SYNTHESIS_CHARS / Math.max(1, outputs.length)));
  const clipped = outputs.map((o) => ({ ...o, clip: clipForSynthesis(o.text, perPhase) }));
  const sourceWords = outputs.reduce((n, o) => n + (o.text.trim().match(/\S+/g)?.length ?? 0), 0);
  const targetWords = synthesisTargetWords(sourceWords);
  const synthesisPrompt = `You have just run the VOLT "${wf.name}" workflow for this client request:

${context}

Specialist outputs, by phase:
${clipped.map((o) => `### ${o.phase} - ${o.agent.name}\n${o.clip.text}${o.clip.truncated ? `\n[truncated here: ${o.clip.omitted.toLocaleString("en-US")} further characters from this phase are not in front of you, so do not imply you read them]` : ""}`).join("\n\n")}

Deliver the requested artifact, organized around the recipient's needs rather than internal phases. ${CLIENT_OUTPUT} Keep source keys for supported claims. Research depth (internal): ${registry.tier}. Use the analytics tools for any figures you add.

Coverage contract: ${outputs.length} workstreams ran. Every one of them appears in the deliverable with its own findings, or is dropped on the record in one line saying why it was not decision-relevant. Aim for about ${targetWords.toLocaleString("en-US")} words: the workstreams produced roughly ${sourceWords.toLocaleString("en-US")}, and a page carrying a fraction of that is a summary of their work, not a synthesis of it.`;
  session.messages.push({ role: "user", content: synthesisPrompt });
  emit({ type: "status", lane: ORCHESTRATOR_LANE, text: "Rudra is synthesising the workflow deliverable" });
  session.leadTier = higher(session.leadTier, tierForStep("synthesis"));
  const synthesis: LoopOptions = {
    catalog,
    lane: ORCHESTRATOR_LANE,
    system: orchestratorSystem(catalog,req.prompt),
    messages: session.messages,
    tools: ["find_skills", "load_skill", "apqc_benchmark", "apqc_pcf", "service_catalogue", "report_inventory", "finance_examples", "score_maturity", "appraise_investment", "build_value_case", "list_templates", "get_template"],
    model: leadModel(registry.engine, modelFor(session.leadTier)).model,
    effort: ORCHESTRATOR_EFFORT,
    emit,
    signal,
    registry,
  };
  const draft = await runAgentLoop(synthesis);
  const coverage = coverageReport(outputs.map((o) => ({ key: `${o.phase}:${o.agent.id}`, label: `${o.phase} - ${o.agent.name}`, text: o.text })), draft);
  const coverageCheck = coverageGate(coverage);
  emit({ type: "status", lane: ORCHESTRATOR_LANE, text: coverageCheck ? `Coverage: ${coverageCheck.detail}` : "Coverage: no distinctive workstream vocabulary to trace" });
  await reviewDraft(synthesis, draft, req.prompt, true, coverageCheck && !coverageCheck.pass ? [coverageCheck.detail] : []);
}

export function errorMessage(err: unknown): string {
  if (err instanceof Anthropic.AuthenticationError) return "Claude API authentication failed - check ANTHROPIC_API_KEY (or run in demo mode).";
  if (err instanceof Anthropic.RateLimitError) return "Claude API rate limit reached - retry shortly.";
  if (err instanceof Anthropic.APIError) return `Claude API error ${err.status ?? ""}: ${err.message}`;
  return err instanceof Error ? err.message : String(err);
}
