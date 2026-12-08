import { describe, expect, it } from "vitest";
import { QUESTION_SETS, answersFrom, assemblePrompt, defaultTailored, detectType, setFor } from "../shared/questionSets";
import { depthContract, numberWord } from "../shared/depth";
import { MIN_WORDS } from "../server/deliverable";

const ASK = "build a point of view HTML page for a bank CFO TO REIMAGINE FUTURE OF FINANCE IN 2030";

describe("a point-of-view page is its own ask type", () => {
  it("is detected from the words a CFO actually types", () => {
    expect(detectType(ASK)).toBe("pov");
    expect(detectType("a POV page on the finance function in 2030")).toBe("pov");
    expect(detectType("our vision for finance by 2030")).toBe("pov");
  });

  it("leaves the neighbouring types alone", () => {
    expect(detectType("Build a board deck on our finance transformation for a regional bank")).toBe("deck");
    expect(detectType("Help me think about our finance team's future")).toBe("other");
  });

  it("keeps the interview short enough to answer", () => {
    const set = setFor("pov");
    expect(set.questions.length).toBeLessThanOrEqual(9);
    for (const group of ["Goal", "Scope", "Evidence", "Output"]) {
      expect(set.questions.filter((x) => x.group === group).length).toBeLessThanOrEqual(3);
    }
    expect(QUESTION_SETS.filter((s) => s.id === "pov")).toHaveLength(1);
  });

  it("carries checks about the stance, the visuals and the decision, not just the slides", () => {
    const set = setFor("pov");
    const checks = set.checks.join(" ");
    expect(checks).toMatch(/stance|claim/i);
    expect(checks).toMatch(/architecture/i);
    expect(checks).toMatch(/falsif/i);
    expect(checks.toLowerCase()).not.toContain("every slide");
  });
});

describe("depthContract", () => {
  it("reads the numbers out of the user's own answers", () => {
    expect(numberWord("four views")).toBe(4);
    expect(numberWord("8 sections, about 2,500 words")).toBe(8);
    expect(numberWord("no figures")).toBeNull();
    const c = depthContract({ views: "four views", len: "6-8 sections, about 10 minutes" });
    expect(c.views).toBe(4);
    expect(c.sections).toBe(8);
  });

  it("never sets a word floor below what the runtime calls a deliverable", () => {
    for (const views of ["three", "five", "six views", ""]) {
      for (const len of ["", "6 sections", "4 sections, 5 minutes", "12 sections"]) {
        expect(depthContract({ views, len }).wordsMin).toBeGreaterThanOrEqual(MIN_WORDS);
      }
    }
  });

  it("stays inside sane bounds whatever it is told", () => {
    const tiny = depthContract({ views: "one view", len: "1 section" });
    expect(tiny.views).toBeGreaterThanOrEqual(3);
    expect(tiny.sections).toBeGreaterThanOrEqual(6);
    const huge = depthContract({ views: "nine views", len: "40 sections" });
    expect(huge.views).toBeLessThanOrEqual(6);
    expect(huge.sections).toBeLessThanOrEqual(10);
    expect(huge.minutes).toBeLessThan(40);
  });

  it("scales minutes with the words it asks for", () => {
    const a = depthContract({ views: "four", len: "6 sections" });
    const b = depthContract({ views: "four", len: "10 sections" });
    expect(b.minutes).toBeGreaterThan(a.minutes);
  });
});

describe("the assembled point-of-view prompt", () => {
  const tailored = defaultTailored("pov");
  const built = (extras = { files: [] as string[], context: "", knowledge: false, kbItems: [] as string[], web: true }) =>
    assemblePrompt({ original: ASK, tailored, answers: answersFrom(tailored), extras });

  it("demands a stance, a depth contract, visuals, a falsifier and a decision", () => {
    const p = built();
    for (const heading of ["## Stance", "## Depth contract", "## Visuals", "## Falsifier", "## Decision", "## Evidence posture"]) {
      expect(p).toContain(heading);
    }
  });

  it("states the computed floor, so the brief and the run cannot disagree", () => {
    const p = built();
    const floor = depthContract({ views: "four views", len: "8 sections, about 2,500 words, 8 minutes" });
    expect(p).toContain(String(floor.sections) + " sections");
    expect(p).toContain(floor.wordsMin.toLocaleString("en-US"));
    expect(p).toMatch(/one reference architecture/i);
    expect(p).toMatch(/two charts/i);
  });

  it("bans the generic openers that make a page read like every other one", () => {
    const p = built();
    expect(p).toMatch(/never open with|do not open with|not open with/i);
    expect(p.toLowerCase()).toContain("rapidly evolving");
  });

  it("chooses its evidence posture from what the project actually holds", () => {
    const bare = built();
    expect(bare).toMatch(/\[insert data\]/);
    const withDocs = built({ files: ["FY24 annual report.pdf"], context: "", knowledge: true, kbItems: ["close playbook"], web: true });
    expect(withDocs).toMatch(/close playbook/);
    expect(withDocs).toMatch(/cite/i);
    const noWeb = built({ files: [], context: "", knowledge: false, kbItems: [], web: false });
    expect(noWeb).toMatch(/do not use/i);
  });

  it("fills the user's own answer into the ask, not a placeholder", () => {
    const withAnswers = { ...answersFrom(tailored), dec: { value: "approve a 90-day pilot", source: "yours" as const } };
    const p = assemblePrompt({ original: ASK, tailored, answers: withAnswers, extras: { files: [], context: "", knowledge: false, kbItems: [], web: true } });
    expect(p).toContain("approve a 90-day pilot");
  });

  it("keeps the running order every prompt already has", () => {
    const p = built();
    const order = ["## Ask", "## Answer as", "## Questions to answer", "## Context", "## Scope", "## Inputs and evidence", "## Output", "## Sources and attachments", "## Guardrails", "## Verifier checks"];
    const at = order.map((h) => p.indexOf(h));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((x, y) => x - y)).toEqual(at);
  });
});
