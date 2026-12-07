import { describe, expect, it } from "vitest";
import { PROMPT_IDEAS } from "../src/promptIdeas";

describe("chat prompt ideas", () => {
  const ideas = PROMPT_IDEAS.flatMap((g) => g.ideas);

  it("has four groups of three unique ideas", () => {
    expect(PROMPT_IDEAS).toHaveLength(4);
    for (const g of PROMPT_IDEAS) expect(g.ideas).toHaveLength(3);
    expect(new Set(ideas).size).toBe(ideas.length);
  });

  it("leads with the finance model the console renders", () => {
    expect(PROMPT_IDEAS[0].group).toBe("Finance model and close");
    expect(PROMPT_IDEAS[0].ideas.join(" ")).toContain("IFRS 9");
  });

  it("keeps each idea short and plain ASCII", () => {
    for (const idea of ideas) {
      expect(idea.length, idea).toBeLessThanOrEqual(160);
      expect(/^[\x20-\x7E]+$/.test(idea), idea).toBe(true);
    }
  });
});
