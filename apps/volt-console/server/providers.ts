/**
 * Providers beyond Claude. GPT (OpenAI) and Grok (xAI) both speak the Responses API, so one adapter
 * (responsesLoop.ts) serves them. Mistral (La Plateforme, which also hosts Zai GLM and DeepSeek models)
 * speaks the OpenAI-compatible chat-completions API, so chatCompletionsLoop.ts serves it.
 *
 * The engine selector decides how far from Claude a run goes. By default (Claude) everything runs on Claude.
 * "Auto" keeps the Claude lead and the high-stakes Opus guard, and sends each specialist brief to the cheapest
 * healthy provider that fits it. An explicit engine (GPT, Grok, Mistral) moves the lead, the synthesis and the
 * specialists to that provider too, with Claude as the fallback for every step: the lead's session, web citations
 * and partner review degrade gracefully rather than failing.
 *
 *   OPENAI_API_KEY  enables GPT     VOLT_MODEL_GPT       (default gpt-6.2-sol)
 *   XAI_API_KEY     enables Grok    VOLT_MODEL_GROK      (default grok-4.3)
 *                                   VOLT_MODEL_GROK_CODE (default grok-code-fast-1)
 *   MISTRAL_API_KEY enables Mistral VOLT_MODEL_MISTRAL   (default mistral-large-4-0, the Opus-class arm)
 *                                   VOLT_MODEL_DEEPSEEK  (default deepseek-v4-1-flash-1017, the cheap workhorse)
 *                                   VOLT_MODEL_GLM_FLASH (default zai-glm-5-3-flash, the budget arm for light briefs)
 */
export type Provider = "anthropic" | "openai" | "xai" | "mistral";
export type Engine = "claude" | "auto" | "gpt" | "grok" | "mistral";
export const ENGINES: readonly Engine[] = ["claude", "auto", "gpt", "grok", "mistral"];

export const providerOf = (model: string): Provider =>
  (/^grok/i.test(model) ? "xai"
    : /^(gpt|o\d|chatgpt)/i.test(model) ? "openai"
    : /^(mistral|magistral|ministral|pixtral|codestral|zai|deepseek)/i.test(model) ? "mistral"
    : "anthropic");

export const BASE_URL: Record<"openai" | "xai" | "mistral", string> = {
  openai: process.env.OPENAI_BASE_URL || "https://api.openai.com/v1",
  xai: process.env.XAI_BASE_URL || "https://api.x.ai/v1",
  mistral: process.env.MISTRAL_BASE_URL || "https://api.mistral.ai/v1",
};
export const keyFor = (p: "openai" | "xai" | "mistral") =>
  (p === "openai" ? process.env.OPENAI_API_KEY : p === "xai" ? process.env.XAI_API_KEY : process.env.MISTRAL_API_KEY) || "";

/** Which non-Claude providers have a key, for the console's engine selector. */
export const availableProviders = () => ({ gpt: !!keyFor("openai"), grok: !!keyFor("xai"), mistral: !!keyFor("mistral") });

/**
 * Model health, in memory. Two states:
 *  - permanent: 401/403/404, or a 400 that says the model id is invalid or retired. Skipped for the process lifetime.
 *  - cooldown: 429 or 5xx. Skipped for COOLDOWN_MS, so a burst of specialists goes to the next usable engine
 *    instead of each one waiting on a provider that is throttling or down.
 */
export const COOLDOWN_MS = 60_000;
const PERMANENT = Number.POSITIVE_INFINITY;
const health = new Map<string, number>(); // model -> epoch ms until which it is skipped
let clock = () => Date.now();
/** Test hook: replace the clock. */
export const setClock = (fn: () => number) => void (clock = fn);

export type Failure = "permanent" | "cooldown" | null;
const BAD_MODEL = /(model|deprecat|retired|not found|does not exist|unknown|invalid|unsupported|not supported|no access)/i;
/** How a provider status (and message, for a 400) should affect the model's health; null when it should not. */
export function classifyFailure(status: number, message = ""): Failure {
  if (status === 401 || status === 403 || status === 404) return "permanent";
  if (status === 400) return BAD_MODEL.test(message) && /model/i.test(message) ? "permanent" : null;
  if (status === 429 || status >= 500) return "cooldown";
  return null;
}

export const markBroken = (model: string) => void health.set(model, PERMANENT);
export const markCooling = (model: string, ms = COOLDOWN_MS) => {
  if (health.get(model) !== PERMANENT) health.set(model, clock() + ms);
};
/** Records a failure by its status; returns how it was classified. */
export function recordFailure(model: string, status: number, message = ""): Failure {
  const f = classifyFailure(status, message);
  if (f === "permanent") markBroken(model);
  else if (f === "cooldown") markCooling(model);
  return f;
}
export const isHealthy = (model: string) => {
  const until = health.get(model);
  if (until === undefined) return true;
  if (until !== PERMANENT && clock() >= until) {
    health.delete(model);
    return true;
  }
  return false;
};
export const resetBroken = () => health.clear();

const model = {
  gpt: () => process.env.VOLT_MODEL_GPT || "gpt-6.2-sol",
  grok: () => process.env.VOLT_MODEL_GROK || "grok-4.3",
  grokCode: () => process.env.VOLT_MODEL_GROK_CODE || "grok-code-fast-1",
  mistral: () => process.env.VOLT_MODEL_MISTRAL || "mistral-large-4-0",
  deepseek: () => process.env.VOLT_MODEL_DEEPSEEK || "deepseek-v4-1-flash-1017",
  glmFlash: () => process.env.VOLT_MODEL_GLM_FLASH || "zai-glm-5-3-flash",
};

/** Syntax that only appears in code: fences, braces, statements, SQL. */
const CODE_SYNTAX = /```|\{[^}]*\}|\([^)]*\);|\bselect\b[\s\S]{1,200}?\bfrom\b/i;
/** Technical words; one alone ("api", "schema", "json" in a pricing brief) proves nothing, two do. */
const CODE_TOKENS = /\b(sql|python|javascript|typescript|script|scripts|scripting|regex|etl|endpoint|endpoints|json|migration|macro|vba|refactor|unit tests?|stack trace)\b/gi;
/** A brief about code or data plumbing: the work a coding model is built for. */
export function codeLike(text: string): boolean {
  if (CODE_SYNTAX.test(text)) return true;
  const found = new Set((text.match(CODE_TOKENS) ?? []).map((t) => t.toLowerCase().replace(/s$/, "")));
  return found.size >= 2;
}

const usable = (m: string) => {
  const p = providerOf(m);
  return p !== "anthropic" && !!keyFor(p) && isHealthy(m);
};

/** The lead's model when the run carries an explicit engine: that provider's general model, or Claude when the engine is Claude/auto or the provider has no usable key. The lead's tier routing (Sonnet/Opus) applies to Claude only; other providers run their one strong model. */
export function leadModel(engine: Engine | undefined, claude: string): { model: string; why: string } {
  if (!engine || engine === "claude" || engine === "auto") return { model: claude, why: "Claude" };
  const lead = engine === "gpt" ? model.gpt() : engine === "grok" ? model.grok() : model.mistral();
  return usable(lead) ? { model: lead, why: `${engine === "gpt" ? "GPT" : engine === "grok" ? "Grok" : "Mistral Large"} (the engine selector)` } : { model: claude, why: "Claude (the chosen engine has no usable key)" };
}

/** Briefs shorter than this are light work: the budget arm takes them without an outcome risk worth paying for. */
export const LIGHT_BRIEF_CHARS = 1200;

/**
 * The model for one specialist: the decision between the Claude model the router chose and the cheaper
 * Mistral-hosted arms, made per brief by (1) outcome - high-stakes finance work always stays on Claude Opus,
 * whatever the engine asks for; (2) capability fit - code-like briefs go to a coding model; (3) token cost -
 * among the arms that fit, the cheapest healthy one runs the step. Every arm falls back to the next and the
 * Claude model is always last, so a missing key or a throttled provider never fails a run.
 * `claude` is the model the Claude router chose; it stays whenever the engine is Claude.
 */
export function specialistModel(engine: Engine | undefined, brief: string, claude: string, guard?: boolean): { model: string; why: string } {
  const stay = { model: claude, why: "Claude" };
  if (!engine || engine === "claude") return stay;
  // `guard` is the per-turn high-stakes decision (this turn's wording, scope or Opus switch), made by the caller.
  // Without it, fall back to the model's name. The chat's lead tier never decides this.
  // The guard pins high-stakes work to Claude Opus under the default and auto engines; an explicit engine
  // choice (GPT, Grok, Mistral) is the user asking for that provider, so it overrides the guard.
  const explicit = engine === "gpt" || engine === "grok" || engine === "mistral";
  if ((guard ?? /opus/i.test(claude)) && !explicit) return { model: claude, why: "Claude (Opus is kept for high-stakes finance work)" };
  const code = codeLike(brief);
  const gpt = model.gpt();
  const grok = code ? model.grokCode() : model.grok();
  const mistralLarge = model.mistral();
  const deepseek = model.deepseek();
  const glmFlash = model.glmFlash();
  if (engine === "mistral") {
    if (code && usable(deepseek)) return { model: deepseek, why: "DeepSeek (code-like brief)" };
    if (brief.length >= LIGHT_BRIEF_CHARS && usable(mistralLarge)) return { model: mistralLarge, why: "Mistral Large (a heavy brief)" };
    if (usable(glmFlash)) return { model: glmFlash, why: "GLM 5.3 Flash (a light brief)" };
    if (usable(deepseek)) return { model: deepseek, why: "DeepSeek" };
    if (usable(mistralLarge)) return { model: mistralLarge, why: "Mistral Large" };
    return stay;
  }
  if (engine === "gpt") return usable(gpt) ? { model: gpt, why: "GPT" } : stay;
  if (engine === "grok") return usable(grok) ? { model: grok, why: code ? "Grok Code" : "Grok" } : stay;
  // auto: the cheapest healthy arm that fits the brief. Code: the coding model, then DeepSeek. General:
  // DeepSeek (a fraction of GPT's price for self-contained briefs the Claude lead integrates), then GPT,
  // then Mistral Large, then Grok.
  if (code && usable(model.grokCode())) return { model: model.grokCode(), why: "Grok Code (code-like brief)" };
  if (code && usable(deepseek)) return { model: deepseek, why: "DeepSeek (code-like brief)" };
  if (usable(deepseek)) return { model: deepseek, why: "DeepSeek (cheapest fit)" };
  if (usable(gpt)) return { model: gpt, why: "GPT" };
  if (usable(mistralLarge)) return { model: mistralLarge, why: "Mistral Large" };
  if (usable(model.grok())) return { model: model.grok(), why: "Grok" };
  return stay;
}

/** USD per million tokens, list prices checked November 2026. Estimates for the usage page; the provider's invoice is the bill. */
export const EXTRA_PRICES: Record<string, { input: number; output: number; cacheRead: number }> = {
  "gpt-6.2-astra": { input: 8, output: 40, cacheRead: 0.4 },
  "gpt-6.2-sol": { input: 2, output: 10, cacheRead: 0.1 },
  "gpt-6.1-terra": { input: 1, output: 5, cacheRead: 0.05 },
  "gpt-6-luna": { input: 0.1, output: 0.5, cacheRead: 0.01 },
  "grok-4.7": { input: 2, output: 6, cacheRead: 0.5 },
  "grok-4.6": { input: 2, output: 6, cacheRead: 0.5 },
  "grok-4.5": { input: 2, output: 6, cacheRead: 0.3 },
  "grok-4.3": { input: 1.25, output: 2.5, cacheRead: 0.2 },
  "grok-4.20": { input: 1.25, output: 2.5, cacheRead: 0.2 },
  // Sources disagree ($0.20/$1.50 at launch, $1/$2 on current lists); the higher figure keeps the estimate safe.
  "grok-code-fast-1": { input: 1, output: 2, cacheRead: 0.2 },
  "grok-build-0.1": { input: 1, output: 2, cacheRead: 0.2 },
  // Mistral La Plateforme list prices, conservative estimates; La Plateforme has no prompt-cache price, so
  // cache reads are priced the same as input (no discount assumed).
  "mistral-large-4-0": { input: 2, output: 6, cacheRead: 2 },
  "mistral-medium-latest": { input: 0.4, output: 2, cacheRead: 0.4 },
  "deepseek-v4-1-flash-1017": { input: 0.3, output: 1.2, cacheRead: 0.3 },
  "zai-glm-5-3-flash": { input: 0.15, output: 0.6, cacheRead: 0.15 },
};
