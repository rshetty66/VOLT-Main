/** Workbench shell (wireframes v3/v4, approved 2026-12-09): switcher, numbered tabs, bottom demo bar. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import appShell from "../src/App.tsx?raw";
import { USE_CASES } from "../shared/useCases";
import { DemoBar } from "../src/components/DemoBar";
import { UseCaseSwitcher } from "../src/components/UseCaseSwitcher";

const uc = USE_CASES[0];

describe("engagement and use case switcher", () => {
  const html = renderToStaticMarkup(
    <UseCaseSwitcher engagements={[{ id: "a", name: "Client A" }, { id: "b", name: "Client B" }]} engagementId="b" onEngagement={() => {}} useCases={USE_CASES} useCaseId={uc.id} onUseCase={() => {}} />,
  );
  it("names the engagement and the use case on one control", () => {
    expect(html).toContain("<b>Client B</b>");
    expect(html).toContain(uc.name);
  });
  it("lists engagements, a new one, and the use cases", () => {
    expect(html).toContain("Client A");
    expect(html).toContain("+ New engagement");
    expect(html).toContain(`${uc.steps.length} demo steps`);
  });
  it("is the top bar's project control (no separate Project select)", () => {
    expect(appShell).toMatch(/<UseCaseSwitcher/);
    expect(appShell).not.toMatch(/>\s*Project\s*<select/);
  });
});

describe("demo bar docked at the bottom", () => {
  it("shows every step before the demo starts, none lit, and Start", () => {
    const html = renderToStaticMarkup(<DemoBar useCase={uc} at={null} onGo={() => {}} onClose={() => {}} />);
    expect(html).not.toContain('aria-current="step"');
    expect(html).toContain("Start ▶");
    for (const s of uc.steps) expect(html).toContain(s.label);
  });
  it("is rendered outside the screen, on every page but the two VOLT chats", () => {
    expect(appShell).toMatch(/<\/TemplateContext\.Provider>\s*\{view !== "console" && view !== "assistant" && <DemoBar useCase=\{useCase\} at=\{demo\}/);
  });
});
