import { describe, expect, it } from "vitest";
import { homeHeadline } from "../src/components/Console";
import { recentChatLabel } from "../src/recentChatLabel";
import { STARTERS } from "../src/starters";

describe("board-ready Console home (spec 2026-12-11, screen 6)", () => {
  it("has 4 starter cards, each with a one-line description", () => {
    expect(STARTERS).toHaveLength(4);
    for (const s of STARTERS) {
      expect(s.description.length).toBeGreaterThan(10);
      expect(s.description.length).toBeLessThanOrEqual(70);
      expect(s.description).not.toMatch(/\n/);
    }
  });
  it("leads with a headline that carries numbers from the catalog", () => {
    const c = { agents: new Array(237).fill({}), workflows: new Array(28).fill({}) } as never;
    expect(homeHeadline(c)).toBe("Ask in your own words: 237 specialists and 28 playbooks are ready.");
  });
  it("shows recent chats in sentence case and keeps proper nouns", () => {
    expect(recentChatLabel("BUILD A CLOSE ACCELERATION PLAN FOR A CANADIAN BANK")).toBe("Close acceleration plan for a Canadian bank");
    expect(recentChatLabel("draft a one-page board paper on replacing our EPM tool")).toBe("One-page board paper on replacing our EPM tool");
  });
});
