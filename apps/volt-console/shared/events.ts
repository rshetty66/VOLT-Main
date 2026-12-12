/** Event protocol streamed from the orchestrator to the UI (Server-Sent Events). */
import type { Scope } from "./scope";
import type { FxRate } from "./fx";
import type { PriorTurn } from "./followUp";

export type RunMode = "live" | "demo";

export type VoltEvent =
  | { type: "run_start"; runId: string; sessionId: string; mode: RunMode; model: string; kind: RunKind; title: string }
  | { type: "phase_start"; index: number; name: string; agents: string[] }
  | { type: "phase_end"; index: number; name: string }
  | { type: "status"; lane: string; text: string }
  | { type: "research"; tier: import("./research.js").Tier }
  | { type: "source"; record: import("./research.js").SourceRecord }
  | { type: "text_delta"; lane: string; text: string }
  /** The lead agent's draft is being replaced by a rewrite (the partner review): clear what was streamed so far. */
  | { type: "text_reset"; lane: string }
  | { type: "tool_call"; lane: string; callId: string; name: string; input: unknown }
  | { type: "tool_result"; lane: string; callId: string; name: string; summary: string; data?: unknown; isError?: boolean }
  | { type: "agent_start"; lane: string; parentLane: string; agentId: string; name: string; layer: string; icon: string; brief: string }
  | { type: "agent_end"; lane: string; agentId: string; ok: boolean }
  | { type: "fallback"; lane: string; from: string; to: string }
  /** One model call's tokens. `model` is the model that served it and `costUsd` an estimate at list price (router.ts). */
  | { type: "usage"; lane: string; inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens?: number; model?: string; costUsd?: number }
  | { type: "error"; lane: string; message: string }
  | { type: "done"; sessionId: string };

export type RunKind = "orchestrate" | "agent" | "workflow";

/** The orchestrator's own lane id; specialist lanes use the consult tool_use id (or phase/agent ids in workflows). */
export const ORCHESTRATOR_LANE = "rudra";

export interface RunRequest {
  sessionId?: string;
  prompt: string;
  /** Run a VOLT multi-phase workflow (e.g. "finance-assessment") on `prompt`. */
  workflowId?: string;
  /** Answers to the workflow intake questions, keyed by question key. */
  intake?: Record<string, string>;
  /** Talk to one VOLT agent directly instead of the Rudra orchestrator. */
  agentId?: string;
  /** Force the offline simulator even when credentials exist. */
  demo?: boolean;
  /** Run every step on the Opus-tier model (the "Opus" switch): overrides the router for this run and the rest of the chat. */
  opus?: boolean;
  /** Whether the project knowledge base may be used, chosen on the prompt review screen; when absent, the request's words decide. */
  knowledge?: boolean;
  /** False when the prompt review screen switched web search off: the run gets no web tools. Absent means the server setting decides. */
  web?: boolean;
  /** Run the independent reviewer on the answer, up to three hand-backs (shared/review.ts). */
  review?: boolean;
  /** Which provider the specialist workstreams run on: Claude (default), Auto (cross-provider), GPT, Grok or Mistral. The lead always runs on Claude. */
  engine?: "claude" | "auto" | "gpt" | "grok" | "mistral";
  /** Uploaded template whose formatting guide the agents apply (see shared/templates.ts). */
  templateId?: string;
  /** The chat's answers to the scope questions (see shared/scope.ts), sent with every message. */
  scope?: Partial<Scope>;
  /** The project the chat belongs to: its memory and knowledge base are read into the run. */
  projectId?: string;
  /** Files the user attached, already read to text by POST /api/attachments/extract. */
  attachments?: { name: string; text: string; uploadId?: string }[];
  /**
   * Which VOLT console sent the ask. Absent: the generic console, industry independent. "banking": the console under
   * Industry solutions > Banking, which answers with the banking knowledge pack. Neither one decides whether the
   * warehouse is queried: only a data question does (shared/dataQuestion.ts).
   */
  industry?: "banking";
  /** The chat's earlier turns (shared/followUp.ts), so follow-ups work even when the server lost the conversation. */
  history?: PriorTurn[];
}

export interface CatalogAgent {
  id: string;
  name: string;
  layer: string;
  icon: string;
  color: string;
  description: string;
  keywords: string[];
  skills: string[];
}

export interface CatalogResponse {
  source: { name: string; commit?: string; ref?: string; built_utc?: string };
  mode: RunMode;
  model: string;
  /** True when VOLT picks the model per step (VOLT_ROUTING is not off). */
  routing?: boolean;
  /** Non-Claude providers with an API key on the server; the engine selector offers only these. */
  engines?: { gpt: boolean; grok: boolean; mistral: boolean };
  agents: CatalogAgent[];
  workflows: { id: string; name: string; icon: string; description: string; agents: string[]; phases: { name: string; agents: string[] }[] }[];
  services: { code: string; name: string; practice: string; subPractice: string; description: string; agents: string[]; workflows: string[]; skills: string[]; coverage: string }[];
  intake: Record<string, { key: string; question: string; options?: string[] }[]>;
  layerColors: Record<string, string>;
  skills: { id: string; name: string; description: string; category: string; resources: string[] }[];
  health: {
    missingSkills: { skill: string; referencedBy: string[] }[];
    missingAgents: { agent: string; referencedBy: string[] }[];
    servicesByCoverage: Record<string, number>;
    lint?: import("./skillLint").SkillLintSummary;
  };
  benchmarks: { key: string; metric: string; unit: string; top25: number; median: number; bottom25: number; lowerIsBetter: boolean }[];
  /** The USD to CAD rate in use (shared/fx.ts): money in benchmarks and cost estimates is shown in CAD at it. */
  fx: FxRate;
}
