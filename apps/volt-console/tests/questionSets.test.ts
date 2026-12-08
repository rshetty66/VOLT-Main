import { describe, expect, it } from "vitest";
import { GROUPS, NO_EXTRAS, QUESTION_SETS, answersFrom, assemblePrompt, defaultTailored, detectType, parseTailored, setFor, tailorSystem } from "../shared/questionSets";
import { tailorPrompt } from "../server/optimize";
import { usesKnowledge } from "../server/orchestrator";

describe("question sets", () => {
  it("keeps every type under 10 questions, at most 3 per group, with known slots only", () => {
    expect(QUESTION_SETS.map((s) => s.id).sort()).toEqual(["acct", "case", "close", "coa", "deck", "market", "other", "pov", "vendor"]);
    for (const s of QUESTION_SETS) {
      expect(s.questions.length).toBeLessThan(10);
      for (const g of GROUPS) expect(s.questions.filter((q) => q.group === g).length).toBeLessThanOrEqual(3);
      const ids = s.questions.map((q) => q.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const t of [s.ask, ...s.covers]) for (const m of t.matchAll(/\{(\w+)\}/g)) expect(ids).toContain(m[1]);
    }
  });
  it("detects the type from the question", () => {
    expect(detectType("How do we get Northwind Bank's month-end close from 11 days to 5?")).toBe("close");
    expect(detectType("Design a chart of accounts for a mid-size Canadian credit union moving to Oracle")).toBe("coa");
    expect(detectType("How should we account for a loan modification under IFRS 9 and what's the US GAAP difference?")).toBe("acct");
    expect(detectType("Scan the market for accounting hub vendors for Canadian insurers")).toBe("market");
    expect(detectType("Build a board deck on our finance transformation for a regional bank")).toBe("deck");
    expect(detectType("Build a business case to automate reconciliations, 140 FTEs in finance ops")).toBe("case");
    expect(detectType("Help us choose between OneStream and Oracle FCCS for consolidation")).toBe("vendor");
    expect(detectType("Help me think about our finance team's future")).toBe("other");
  });
  it("only asks the model to pick a type when the rule finds none", () => {
    expect(tailorSystem("close")).not.toContain("First pick the type");
    expect(tailorSystem("other")).toContain("First pick the type");
  });
});

describe("prompt assembly", () => {
  const original = "How do we get Northwind Bank's month-end close from 11 days to 5?";
  const t = { ...defaultTailored("close"), examples: { ...defaultTailored("close").examples, now: { value: "11 business days", source: "question" as const } } };
  it("labels defaults, keeps the user's facts plain and rewrites the ask", () => {
    const p = assemblePrompt({ original, tailored: t, answers: answersFrom(t), extras: NO_EXTRAS });
    expect(p).toContain("from 11 business days to day 5 within 12 months");
    expect(p).toContain("- Close today: 11 business days");
    expect(p).toContain("- Target and date (assume, confirm): day 5 within 12 months");
    expect(p).toContain(`Original question: "${original}"`);
    expect(p).toContain("## Verifier checks");
  });
  it("sends a skipped or edited answer as such", () => {
    const answers = { ...answersFrom(t), target: { value: "Day 4", source: "yours" as const }, pain: { value: "x", source: "default" as const, skipped: true } };
    const p = assemblePrompt({ original, tailored: t, answers, extras: NO_EXTRAS });
    expect(p).toContain("- Target and date: Day 4");
    expect(p).toContain("to Day 4,");
    expect(p).toContain("- Known pain points: not given. State the assumption you use.");
  });
  it("adds files, context and sources, and leaves the knowledge base out unless turned on", () => {
    const off = assemblePrompt({ original, tailored: t, answers: { ...answersFrom(t), pain: { value: "", source: "yours" } }, extras: { ...NO_EXTRAS, files: ["Close.xlsx"], context: "Board meets in March" } });
    expect(off).toContain("Attached files (use as evidence, cite by name): Close.xlsx");
    expect(off).toContain("Extra context from the user: Board meets in March");
    expect(off).toContain("Check the attached files and added context first");
    expect(off).not.toMatch(/knowledge base/i);
    expect(off).toContain("Web search: allowed");
    const on = assemblePrompt({ original, tailored: t, answers: answersFrom(t), extras: { ...NO_EXTRAS, knowledge: true, kbItems: ["FY26 calendar.xlsx"], web: false } });
    expect(on).toContain("Knowledge base: allowed. Use only: FY26 calendar.xlsx");
    expect(on).toContain("Web search: do not use.");
  });
  it("lets the review screen's choice decide the knowledge base", () => {
    expect(usesKnowledge({ prompt: "use the knowledge base", knowledge: false, projectId: "general" })).toBe(false);
  });
});

describe("tailoring reply", () => {
  const original = "Scan the market for accounting hub vendors for Canadian insurers";
  const ex = (src: "question" | "default") => Object.fromEntries(setFor("market").questions.map((q) => [q.id, { value: q.id === "geo" ? "Canadian insurers" : `value ${q.id}`, source: src }]));
  const reply = (over: object = {}) => JSON.stringify({ type: "market", ask: "Scan {mkt} for accounting hub vendors in {geo}.", examples: ex("question"), ...over });
  it("keeps a value as from the question only when it shares words with it", () => {
    const t = parseTailored(reply(), original, "market");
    expect(t?.examples.geo.source).toBe("question");
    expect(t?.examples.hz.source).toBe("default");
  });
  it("rejects unknown slots, missing questions and bad JSON", () => {
    expect(parseTailored(reply({ ask: "Scan {nope}." }), original, "market")).toBeNull();
    expect(parseTailored(reply({ examples: {} }), original, "market")).toBeNull();
    expect(parseTailored("sure, here it is", original, "market")).toBeNull();
  });
  it("takes the model's type only when the rule found none", () => {
    expect(parseTailored(reply(), "something vague here", "other")?.type).toBe("market");
    expect(parseTailored(reply({ type: "close" }), original, "market")?.type).toBe("market");
  });
  it("tries Haiku, then Sonnet, then gives up", async () => {
    const models: string[] = [];
    const client = (texts: string[]) => ({ messages: { create: async (a: { model: string }) => {
      models.push(a.model);
      return { content: [{ type: "text", text: texts.shift() ?? "" }], usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: "end_turn" };
    } } }) as never;
    const r = await tailorPrompt(original, new AbortController().signal, client(["not json", reply()]));
    expect(r?.type).toBe("market");
    expect(models).toHaveLength(2);
    expect(models[0]).toMatch(/haiku/);
    expect(await tailorPrompt(original, new AbortController().signal, client(["x", "y"]))).toBeNull();
  });
});
