import { describe, expect, it } from "vitest";
import appShell from "../src/App.tsx?raw";
import { MORE, PILLARS, moreItems, pillarOf, presentDefault } from "../src/pillars";

describe("four-pillar rail (UX redesign PR 1)", () => {
  it("has exactly the four pillars, in demo order", () => {
    expect(PILLARS.map((p) => p.label)).toEqual(["Process flows", "FIM", "Orchestration", "Views"]);
  });

  it("maps each pillar's screens back to it, and other screens to More", () => {
    expect(pillarOf("workflows")).toBe("process");
    expect(pillarOf("product")).toBe("fim");
    expect(pillarOf("explorer")).toBe("fim");
    expect(pillarOf("console")).toBe("orchestration");
    expect(pillarOf("architect")).toBe("views");
    expect(pillarOf("history")).toBeNull();
  });

  it("keeps every existing screen reachable (pillar or More)", () => {
    const reachable = new Set([...PILLARS.flatMap((p) => [p.view, ...p.also]), ...MORE.map((m) => m.view)]);
    for (const v of ["console", "workflows", "agents", "skills", "services", "templates", "analytics", "quant", "product", "explorer", "finance", "health", "history", "usage", "uploads", "ledger", "projects", "studio", "architect"]) {
      expect(reachable.has(v as never), v).toBe(true);
    }
  });

  it("hides admin screens in client-safe mode", () => {
    const safe = moreItems(true).map((m) => m.view);
    expect(safe).not.toContain("usage");
    expect(safe).not.toContain("health");
    expect(safe).not.toContain("ledger");
    expect(safe).not.toContain("agents");
    expect(moreItems(false).length).toBe(MORE.length);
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
