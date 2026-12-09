import { describe, expect, it } from "vitest";
import appShell from "../src/App.tsx?raw";
import { readdirSync } from "node:fs";
import { PILLARS, pillarOf, presentDefault } from "../src/pillars";

describe("four pillars as numbered top tabs (UX redesign PR 1, wireframes v2)", () => {
  it("has exactly the four pillars, in demo order", () => {
    expect(PILLARS.map((p) => `${p.num} ${p.label}`)).toEqual(["01 Process flows", "02 Finance process taxonomy", "03 FIM architecture & process flows", "04 Agentic telemetry & approvals"]);
  });

  it("maps each pillar's screens back to it; only Usage sits outside", () => {
    expect(pillarOf("process")).toBe("process");
    expect(pillarOf("workflows")).toBe("orchestration");
    expect(pillarOf("fim")).toBe("fim");
    expect(pillarOf("approvals")).toBe("orchestration");
    expect(pillarOf("console")).toBe("orchestration");
    expect(pillarOf("history")).toBe("orchestration");
    expect(pillarOf("architect")).toBe("views");
    expect(pillarOf("templates")).toBe("views");
    expect(pillarOf("usage")).toBeNull();
  });

  it("puts nothing in the top tabs but the four pillars, and has no side rail", () => {
    const tabs = appShell.match(/<nav className="ptabs"[\s\S]*?<\/nav>/)?.[0] ?? "";
    expect(tabs).toMatch(/PILLARS\.map\(/);
    expect(tabs).not.toMatch(/<details|More/);
    expect(appShell).not.toMatch(/className="nav rail"/);
  });

  it("has deleted the seven cut screens (2026-12-09 hard cut)", () => {
    const files = readdirSync(new URL("../src/components", import.meta.url));
    for (const f of ["Services", "Analytics", "FinancialAnalytics", "Studio", "SkillFinder", "ReferenceNav", "Health"]) expect(files, f).not.toContain(`${f}.tsx`);
    expect(appShell).not.toMatch(/<Agents |SkillFinder|Agent Registry/);
  });

  it("has cut the screens folded into the pillars (PR 7)", () => {
    const files = readdirSync(new URL("../src/components", import.meta.url));
    for (const f of ["ProductView", "FinanceStudio", "LifecycleExplorer", "LedgerReview"]) expect(files, f).not.toContain(`${f}.tsx`);
  });

  it("defaults to client-safe unless this browser explicitly turned it off", () => {
    expect(presentDefault(null)).toBe(true);
    expect(presentDefault("on")).toBe(true);
    expect(presentDefault("off")).toBe(false);
    expect(appShell).toMatch(/presentDefault\(localStorage\.getItem\("volt\.present"\)\)/);
  });

  it("sends the header command bar to orchestration", () => {
    expect(appShell).toMatch(/className="command-bar"/);
    expect(appShell).toMatch(/start\(\{ prompt \}, "All specialists", "orchestrate"\)/);
  });
});
