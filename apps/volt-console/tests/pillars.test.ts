import { describe, expect, it } from "vitest";
import appShell from "../src/App.tsx?raw";
import { readdirSync, readFileSync } from "node:fs";
import { NAV, NAV_ITEMS, navOf, presentDefault } from "../src/pillars";

describe("side bar navigation (Rakesh 2026-12-10, wireframes v7/v8)", () => {
  it("has Workspace, Industry solutions > Banking and Admin, in his order", () => {
    expect(NAV.map((g) => `${g.title}: ${g.items.map((n) => n.label).join(", ")}`)).toEqual([
      "Workspace: VOLT console, Workflows, Skill finder",
      "Industry solutions: VOLT assistant, Close, Business events, Accounting events, Ledger design, FIM & lineage, Flows",
      "Admin: Chat history, Knowledge base, Usage",
    ]);
    expect(NAV[1].industry).toBe("Banking");
    expect(NAV[1].soon).toEqual(["Insurance", "Asset management"]);
  });

  it("gives every screen a side bar entry", () => {
    expect(navOf("process")).toBe("close");
    expect(navOf("telemetry")).toBe("close");
    expect(navOf("approvals")).toBe("close");
    expect(navOf("events")).toBe("events");
    expect(navOf("accounting")).toBe("accounting");
    expect(navOf("fim")).toBe("fim");
    expect(navOf("architect")).toBe("flows");
    expect(navOf("templates")).toBe("flows");
    expect(navOf("console")).toBe("console");
    expect(navOf("projects")).toBe("console");
    expect(navOf("skills")).toBe("skills");
    expect(navOf("history")).toBe("history");
    expect(navOf("uploads")).toBe("uploads");
    expect(navOf("usage")).toBe("usage");
    expect(navOf("assistant")).toBe("assistant");
    expect(new Set(NAV_ITEMS.map((n) => n.view)).size).toBe(NAV_ITEMS.length);
  });

  it("has no top tabs any more: the side bar is the only navigation", () => {
    expect(appShell).not.toMatch(/className="ptabs"/);
    expect(appShell).toMatch(/<aside className="side-nav"/);
  });

  it("restores Skill finder, keeps the other cut screens deleted", () => {
    const files = readdirSync(new URL("../src/components", import.meta.url));
    expect(files).toContain("SkillFinder.tsx");
    for (const f of ["Services", "Analytics", "FinancialAnalytics", "Studio", "ReferenceNav", "Health", "ProductView", "FinanceStudio", "LifecycleExplorer", "LedgerReview"]) expect(files, f).not.toContain(`${f}.tsx`);
  });

  it("names no vendor on the Skill finder suggestions", () => {
    const src = readFileSync(new URL("../src/components/SkillFinder.tsx", import.meta.url), "utf8");
    expect(src).not.toMatch(/Workday|SAP|Oracle|Murex|Temenos|TSYS/);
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
