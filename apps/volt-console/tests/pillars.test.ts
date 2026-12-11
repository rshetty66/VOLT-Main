import { describe, expect, it } from "vitest";
import appShell from "../src/App.tsx?raw";
import { readdirSync, readFileSync } from "node:fs";
import { dataStatusLine, NAV, NAV_ITEMS, navOf, presentDefault, spendLabel } from "../src/pillars";

describe("side bar navigation (board-ready spec, Rakesh 2026-12-11)", () => {
  it("has Workspace, Banking, Library and Admin, in his order", () => {
    expect(NAV.map((g) => `${g.title}: ${g.items.map((n) => n.label).join(", ")}`)).toEqual([
      "Workspace: Console, Playbooks, Skill finder",
      "Banking: Ledger design, Business events, Accounting events, Data lineage, Close, Agent studio",
      "Library: Chats, Knowledge base",
      "Admin: Usage & billing, Settings",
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
    expect(navOf("templates")).toBe("settings");
    expect(navOf("console")).toBe("console");
    expect(navOf("projects")).toBe("console");
    expect(navOf("skills")).toBe("skills");
    expect(navOf("history")).toBe("history");
    expect(navOf("uploads")).toBe("uploads");
    expect(navOf("usage")).toBe("usage");
    expect(new Set(NAV_ITEMS.map((n) => n.view)).size).toBe(NAV_ITEMS.length);
  });

  it("labels the footer status and the spend pill in plain words", () => {
    expect(dataStatusLine({ live: true, source: "warehouse", generated: "2026-12-11 20:05" })).toBe("Connected to Databricks · last refresh 20:05");
    expect(dataStatusLine({ source: "snapshot", generated: "2026-12-07 14:44" })).toBe("Databricks snapshot · last refresh 2026-12-07 14:44");
    expect(dataStatusLine(null)).toBe("Not connected to Databricks");
    expect(spendLabel("CA$106.46")).toBe("Est. AI spend: CA$106.46 (30 days)");
    expect(appShell).toContain('placeholder="Ask VOLT or search…"');
    expect(appShell).toContain("Agent mode: <b>");
    expect(appShell).toContain("Coming soon");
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
