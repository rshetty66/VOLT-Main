/** Use case and demo bar (UX redesign PR 6) plus the lifecycle view: one story across the four pillars. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import appShell from "../src/App.tsx?raw";
import { USE_CASES } from "../shared/useCases";
import { DemoBar } from "../src/components/DemoBar";
import { LifecycleView, byLob, reach, type CoverageRow } from "../src/components/ViewsPillar";
import { navOf as pillarOf } from "../src/pillars";
import snapshot from "../server/knowledge/finance/finance.json";

describe("use case", () => {
  const uc = USE_CASES[0];
  it("tells the agreed story in order", () => {
    expect(uc.steps.map((s) => s.id)).toEqual(["current", "future", "agents", "approve", "trace", "arch", "map"]);
  });
  it("only ever opens a pillar screen", () => {
    for (const s of uc.steps) expect(pillarOf(s.view), s.id).not.toBeNull();
  });
  it("renders the steps with the current one marked and what to say", () => {
    const html = renderToStaticMarkup(<DemoBar useCase={uc} at={1} onGo={() => {}} onClose={() => {}} />);
    expect(html).toContain('aria-current="step"');
    expect(html).toContain("Agentic AI lane");
    expect(html).toContain("Future state");
  });
  it("is reachable from the header and opens tabs by step", () => {
    expect(appShell).toMatch(/<DemoBar /);
    expect(appShell).toMatch(/initial=\{focus\.tab === "trace"/);
  });
});

describe("product lifecycle", () => {
  const rows = (snapshot as { coverage: { rows: CoverageRow[] } }).coverage.rows;
  it("counts an unbroken run of stages from declared events", () => {
    expect(reach({ product: "P", group: "g", lob: "l", events: 3, instruments: 0, journals: 5, fim_lines: 1, status: "" })).toBe(1);
    expect(reach({ product: "P", group: "g", lob: "l", events: 3, instruments: 2, journals: 5, fim_lines: 1, status: "" })).toBe(4);
  });
  it("shows 14 of 26 products reaching FIM lines in the snapshot", () => {
    expect(rows.filter((r) => reach(r) === 4).length).toBe(14);
    expect(renderToStaticMarkup(<LifecycleView rows={rows} withheld={2} />)).toContain("14 of 26 products");
  });
  it("groups by line of business, furthest-reaching first", () => {
    const retail = byLob(rows).find(([lob]) => lob === "Retail")![1];
    expect(reach(retail[0])).toBe(4);
    expect(reach(retail[retail.length - 1])).toBeLessThan(4);
  });
});
