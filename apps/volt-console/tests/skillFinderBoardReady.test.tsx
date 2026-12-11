import { describe, expect, it } from "vitest";
import { firstSentence, scoreShare, startingPoints, type Match } from "../src/components/SkillFinder";

const m = (id: string, description = "Does a thing. More detail.") => ({ id, name: id, description, category: "General", resources: [], score: 1, usedBy: [] }) as Match;

describe("board-ready Skill finder (spec 2026-12-11, screen 8)", () => {
  it("shows six starting packs: top match per common task, no repeats, no vendor-named packs", () => {
    const r = [
      { task: "a", top: m("one") }, { task: "b", top: m("one") }, { task: "c", top: m("oracle-erp-cloud-wiki") },
      { task: "d", top: m("two") }, { task: "e" }, { task: "f", top: m("three") }, { task: "g", top: m("four") },
      { task: "h", top: m("five") }, { task: "i", top: m("six") }, { task: "j", top: m("seven") },
    ];
    expect(startingPoints(r).map((x) => x.top.id)).toEqual(["one", "two", "three", "four", "five", "six"]);
  });
  it("labels the match score as a bar against the best match", () => {
    expect(scoreShare(34.3, 34.3)).toBe(100);
    expect(scoreShare(7.8, 34.3)).toBe(23);
    expect(scoreShare(0.1, 34.3)).toBe(4);
  });
  it("keeps the card text to the first sentence", () => {
    expect(firstSentence("Nostro/Vostro reconciliation for correspondent banking. Matches internal GL.")).toBe("Nostro/Vostro reconciliation for correspondent banking.");
  });
});
