import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CatalogResponse } from "../shared/events";
import { PLAYBOOK_GROUPS, Workflows, playbookGroup, playbookOutcome, playbooksHeadline } from "../src/components/Workflows";

const IDS = ["ma-due-diligence", "close-optimization", "pillar-3-disclosure", "bcar-capital-reporting", "client-deliverable", "consulting-ops", "platform-dev-sprint", "competitive-intel", "ma-finance-transformation", "finance-assessment", "epm-specialty-planning", "hire-to-retire", "payroll-to-gl", "job-architecture-design", "source-to-pay", "sap-bank-analyzer", "sap-fpsl", "sap-concur", "program-lifecycle", "lifecycle-mobilize", "lifecycle-assess", "lifecycle-select", "lifecycle-design", "lifecycle-build", "lifecycle-data-cutover", "lifecycle-adopt", "lifecycle-value", "intelligent-payables"];
const wf = (id: string) => ({ id, name: id, icon: "", description: "Reduce close cycle — diagnosis, target model, roadmap.", agents: [], phases: [{ name: "One", agents: ["a", "b"] }, { name: "Two", agents: ["b", "c"] }] });
const catalog = { workflows: IDS.map(wf), agents: [] } as unknown as CatalogResponse;

describe("board-ready Playbooks (spec 2026-12-11, screen 7)", () => {
  it("places every one of the 28 playbooks in Diagnose, Design, Build or Run", () => {
    const counts = Object.fromEntries(PLAYBOOK_GROUPS.map((g) => [g.id, IDS.filter((id) => playbookGroup(id) === g.id).length]));
    expect(counts).toEqual({ diagnose: 6, design: 6, build: 8, run: 8 });
    expect(playbooksHeadline(catalog.workflows)).toBe("28 playbooks in 4 stages: 6 diagnose, 6 design, 8 build, 8 run.");
  });
  it("draws neutral cards with title, outcome, phases, agents and Start; phases collapsed", () => {
    const html = renderToStaticMarkup(<Workflows catalog={catalog} onLaunch={() => {}} onOpenAgent={() => {}} />);
    expect(html.match(/class="pbk-card/g)).toHaveLength(6);
    expect(html).toContain("2 phases");
    expect(html).toContain("3 agents");
    expect(html.match(/>Start</g)).toHaveLength(6);
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain("pbk-phases");
  });
  it("keeps the outcome short and the full description on hover", () => {
    expect(playbookOutcome("Reduce close cycle — diagnosis, target model, roadmap.")).toBe("Reduce close cycle");
    expect(playbookOutcome("Current-state diagnostic, brownfield inventory (greenfield: target landscape) and gaps.")).toBe("Current-state diagnostic, brownfield inventory");
    expect(playbookOutcome("SAP Concur Implementation: Expense.")).toBe("Travel and expense platform Implementation");
  });
  it("uses the shared dark tokens, not a coloured border per card", () => {
    const css = readFileSync(join(__dirname, "../src/styles.css"), "utf8");
    expect(css).toMatch(/\.pbk-card \{[^}]*border: 1px solid var\(--bd-line\)/);
  });
});
