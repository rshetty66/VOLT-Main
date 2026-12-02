import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { codeLike, COOLDOWN_MS, isHealthy, leadModel, LIGHT_BRIEF_CHARS, providerOf, recordFailure, resetBroken, markBroken, setClock, specialistModel } from "../server/providers";
import { specialistOpusReason } from "../server/router";
import { estimateCost } from "../server/router";

const SONNET = "claude-sonnet-5-5";
const OPUS = "claude-opus-5-5";
const env = { ...process.env };
beforeEach(() => {
  delete process.env.OPENAI_API_KEY;
  delete process.env.XAI_API_KEY;
  delete process.env.MISTRAL_API_KEY;
  resetBroken();
});
afterEach(() => {
  process.env = { ...env };
});

describe("providerOf", () => {
  it("reads the provider from the model id", () => {
    expect(providerOf("claude-opus-5-5")).toBe("anthropic");
    expect(providerOf("gpt-6.2-sol")).toBe("openai");
    expect(providerOf("grok-4.3")).toBe("xai");
    expect(providerOf("grok-code-fast-1")).toBe("xai");
    expect(providerOf("mistral-large-4-0")).toBe("mistral");
    expect(providerOf("mistral-medium-latest")).toBe("mistral");
    expect(providerOf("deepseek-v4-1-flash-1017")).toBe("mistral");
    expect(providerOf("zai-glm-5-3-flash")).toBe("mistral");
  });
});

describe("specialistModel", () => {
  const brief = "Assess the close process maturity and propose a roadmap.";
  it("stays on Claude by default and with no keys", () => {
    expect(specialistModel(undefined, brief, SONNET).model).toBe(SONNET);
    expect(specialistModel("claude", brief, SONNET).model).toBe(SONNET);
    expect(specialistModel("auto", brief, SONNET).model).toBe(SONNET);
    expect(specialistModel("gpt", brief, SONNET).model).toBe(SONNET);
  });
  it("keeps Opus work on Claude under auto, and lets an explicit engine take it", () => {
    process.env.OPENAI_API_KEY = "k";
    process.env.XAI_API_KEY = "k";
    expect(specialistModel("auto", brief, OPUS).model).toBe(OPUS);
    expect(specialistModel("gpt", brief, OPUS).model).toBe("gpt-6.2-sol");
    expect(specialistModel("grok", brief, OPUS).model).toBe("grok-4.3");
  });
  it("sends a chosen engine's work to that provider", () => {
    process.env.OPENAI_API_KEY = "k";
    process.env.XAI_API_KEY = "k";
    expect(specialistModel("gpt", brief, SONNET).model).toBe("gpt-6.2-sol");
    expect(specialistModel("grok", brief, SONNET).model).toBe("grok-4.3");
    expect(specialistModel("grok", "Write a SQL script to reconcile the ledger", SONNET).model).toBe("grok-code-fast-1");
  });
  it("auto uses the coding model for code-like briefs, then GPT, then Grok", () => {
    process.env.OPENAI_API_KEY = "k";
    process.env.XAI_API_KEY = "k";
    expect(specialistModel("auto", "Write a python script for the ETL", SONNET).model).toBe("grok-code-fast-1");
    expect(specialistModel("auto", brief, SONNET).model).toBe("gpt-6.2-sol");
    delete process.env.OPENAI_API_KEY;
    expect(specialistModel("auto", brief, SONNET).model).toBe("grok-4.3");
  });
  it("auto takes the cheapest fit when only Mistral has a key", () => {
    process.env.MISTRAL_API_KEY = "k";
    expect(specialistModel("auto", "Write a python script for the ETL", SONNET).model).toBe("deepseek-v4-1-flash-1017");
    expect(specialistModel("auto", brief, SONNET).model).toBe("deepseek-v4-1-flash-1017");
    expect(specialistModel("auto", brief, SONNET).why).toMatch(/cheapest/);
  });
  it("skips a model that was refused", () => {
    process.env.OPENAI_API_KEY = "k";
    markBroken("gpt-6.2-sol");
    expect(specialistModel("gpt", brief, SONNET).model).toBe(SONNET);
  });
  it("honours model overrides", () => {
    process.env.XAI_API_KEY = "k";
    process.env.VOLT_MODEL_GROK = "grok-4.7";
    expect(specialistModel("grok", brief, SONNET).model).toBe("grok-4.7");
  });
});

describe("the Mistral engine: the Opus-or-DeepSeek decision", () => {
  const brief = "Assess the close process maturity and propose a roadmap.";
  it("keeps high-stakes work on Claude under auto, and lets the explicit Mistral engine take it", () => {
    process.env.MISTRAL_API_KEY = "k";
    expect(specialistModel("auto", brief, OPUS).model).toBe(OPUS);
    expect(specialistModel("auto", brief, OPUS).why).toMatch(/Opus/);
    // The mistral arm decision still applies: this brief is light, so the budget arm runs it.
    expect(specialistModel("mistral", brief, OPUS).model).toBe("zai-glm-5-3-flash");
    const heavy = "Assess the target operating model. ".repeat(120);
    expect(specialistModel("mistral", heavy, OPUS).model).toBe("mistral-large-4-0");
    expect(specialistModel("mistral", "design the chart of accounts", SONNET, true).model).toBe("zai-glm-5-3-flash");
  });
  it("stays on Claude with no key", () => {
    expect(specialistModel("mistral", brief, SONNET).model).toBe(SONNET);
  });
  it("sends code-like briefs to DeepSeek and light briefs to the budget arm", () => {
    process.env.MISTRAL_API_KEY = "k";
    expect(specialistModel("mistral", "Write a SQL script to reconcile the ledger", SONNET).model).toBe("deepseek-v4-1-flash-1017");
    expect(specialistModel("mistral", "a plain light brief", SONNET).model).toBe("zai-glm-5-3-flash");
    expect(specialistModel("mistral", "a plain light brief", SONNET).why).toMatch(/light/);
  });
  it("sends a heavy brief to the Opus-class Mistral arm", () => {
    process.env.MISTRAL_API_KEY = "k";
    const heavy = "Assess the target operating model. ".repeat(120);
    expect(heavy.length).toBeGreaterThan(LIGHT_BRIEF_CHARS);
    expect(specialistModel("mistral", heavy, SONNET).model).toBe("mistral-large-4-0");
  });
  it("falls down the arms when a model was refused, and to Claude when all are", () => {
    process.env.MISTRAL_API_KEY = "k";
    markBroken("deepseek-v4-1-flash-1017");
    expect(specialistModel("mistral", "Write a SQL script to reconcile the ledger", SONNET).model).toBe("zai-glm-5-3-flash");
    markBroken("zai-glm-5-3-flash");
    expect(specialistModel("mistral", "a plain light brief", SONNET).model).toBe("mistral-large-4-0");
    markBroken("mistral-large-4-0");
    expect(specialistModel("mistral", "a plain light brief", SONNET).model).toBe(SONNET);
    resetBroken();
  });
  it("honours model overrides on every arm", () => {
    process.env.MISTRAL_API_KEY = "k";
    process.env.VOLT_MODEL_MISTRAL = "mistral-medium-latest";
    const heavy = "Assess the target operating model. ".repeat(120);
    expect(specialistModel("mistral", heavy, SONNET).model).toBe("mistral-medium-latest");
  });
});

describe("leadModel", () => {
  it("keeps the tier-routed Claude model for Claude, auto and no engine", () => {
    expect(leadModel(undefined, SONNET).model).toBe(SONNET);
    expect(leadModel("claude", OPUS).model).toBe(OPUS);
    expect(leadModel("auto", SONNET).model).toBe(SONNET);
  });
  it("sends the lead to the explicit engine's strong model when its key exists", () => {
    process.env.OPENAI_API_KEY = "k";
    process.env.MISTRAL_API_KEY = "k";
    expect(leadModel("gpt", SONNET).model).toBe("gpt-6.2-sol");
    expect(leadModel("mistral", SONNET).model).toBe("mistral-large-4-0");
  });
  it("falls back to Claude when the engine has no key", () => {
    expect(leadModel("gpt", SONNET).model).toBe(SONNET);
    expect(leadModel("grok", SONNET).model).toBe(SONNET);
  });
  it("falls back to Claude when the engine's model was refused", () => {
    process.env.OPENAI_API_KEY = "k";
    markBroken("gpt-6.2-sol");
    expect(leadModel("gpt", SONNET).model).toBe(SONNET);
    resetBroken();
  });
});

describe("codeLike and prices", () => {
  it("spots coding briefs", () => {
    expect(codeLike("fix the SQL query and the python ETL")).toBe(true);
    expect(codeLike("run ```select * from gl```")).toBe(true);
    expect(codeLike("SELECT id FROM ledger WHERE x = 1")).toBe(true);
    expect(codeLike("design the target operating model")).toBe(false);
    expect(codeLike("price the API and the pricing schema for the client")).toBe(false);
    expect(codeLike("review the json export")).toBe(false);
  });
  it("prices the new models", () => {
    const t = { inputTokens: 1_000_000, outputTokens: 1_000_000, cacheReadTokens: 0 };
    expect(estimateCost("gpt-6.2-sol", t)).toBeCloseTo(12);
    expect(estimateCost("grok-4.3", t)).toBeCloseTo(3.75);
    expect(estimateCost("claude-sonnet-5-5", t)).toBeCloseTo(12);
    expect(estimateCost("mistral-large-4-0", t)).toBeCloseTo(8);
    expect(estimateCost("deepseek-v4-1-flash-1017", t)).toBeCloseTo(1.5);
    expect(estimateCost("zai-glm-5-3-flash", t)).toBeCloseTo(0.75);
  });
});

describe("per-turn guardrail", () => {
  it("auto keeps Opus work on Claude; an explicit engine takes it", () => {
    process.env.OPENAI_API_KEY = "k";
    expect(specialistModel("auto", "a plain brief", OPUS, true).model).toBe(OPUS);
    expect(specialistModel("gpt", "a plain brief", OPUS, true).model).toBe("gpt-6.2-sol");
    expect(specialistModel("gpt", "a plain brief", SONNET, true).model).toBe("gpt-6.2-sol");
  });
  it("decides from this turn's wording, scope and switch, not the session", () => {
    expect(specialistOpusReason({ prompt: "what is a payback period?" })).toBeNull();
    expect(specialistOpusReason({ prompt: "ASC 606 treatment" })).toMatch(/high-stakes/);
    expect(specialistOpusReason({ prompt: "x", scope: { depth: "deep" } })).toMatch(/Deep/);
    expect(specialistOpusReason({ prompt: "x", scope: { deliverables: ["pptx"] } })).toMatch(/pptx/);
    expect(specialistOpusReason({ prompt: "x", opus: true })).toMatch(/switch/);
  });
});

describe("model health", () => {
  it("skips a retired model for good and a throttled one for 60 seconds", () => {
    let now = 1_000;
    setClock(() => now);
    expect(recordFailure("grok-code-fast-1", 404)).toBe("permanent");
    expect(recordFailure("grok-4.3", 429)).toBe("cooldown");
    expect(recordFailure("gpt-6.2-sol", 400, "The model `x` does not exist")).toBe("permanent");
    expect(recordFailure("gpt-6.1-terra", 400, "bad tool schema")).toBeNull();
    expect(isHealthy("grok-4.3")).toBe(false);
    now += COOLDOWN_MS - 1;
    expect(isHealthy("grok-4.3")).toBe(false);
    now += 1;
    expect(isHealthy("grok-4.3")).toBe(true);
    now += 10 * COOLDOWN_MS;
    expect(isHealthy("grok-code-fast-1")).toBe(false);
    expect(isHealthy("gpt-6.1-terra")).toBe(true);
    setClock(() => Date.now());
  });
  it("routes a burst to the next usable engine while one cools down", () => {
    process.env.OPENAI_API_KEY = "k";
    process.env.XAI_API_KEY = "k";
    recordFailure("gpt-6.2-sol", 503);
    expect(specialistModel("auto", "a plain brief", SONNET).model).toBe("grok-4.3");
    resetBroken();
  });
});
