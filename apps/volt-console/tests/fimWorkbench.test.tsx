/** Tab [03] Workbench view (wireframes v4, agent style): counts from the Databricks snapshot, generic names, no pink. */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { STAGES, STAGE_COLOR, WorkbenchView, sourceLabel, sourceMix, stageFacts, telemetry, type CloseRun, type Overview } from "../src/components/FimWorkbench";
import type { Flow } from "../src/components/FimTrace";

const snap = JSON.parse(readFileSync(join(__dirname, "../server/knowledge/finance/finance.json"), "utf8"));
const flows: Flow[] = snap.lineage.flows;
const runs: CloseRun[] = snap.close.runs;
const gates = ["r2r", "coverage", "events", "fx", "close", "gaap"].flatMap((k) => snap[k].gates as { status: string }[]);
const overview: Overview = {
  generated: snap.generated,
  catalog: snap.catalog,
  journals: { count: snap.lineage.journals, lines: snap.lineage.lines, outside_lineage: snap.lineage.journals_outside_lineage },
  taxonomy: { fim_lines: snap.lineage.taxonomy, fim_lines_in_use: snap.lineage.fprs, rules: snap.lineage.rules },
  gates: { passed: gates.filter((g) => g.status === "PASS").length, total: gates.length },
};
const VENDORS = /temenos|tsys|murex|peoplesoft|obiee|calypso|oracle|sap\b/i;

describe("source names", () => {
  it("never show a vendor name", () => {
    for (const s of new Set(flows.map((f) => f.src))) expect(sourceLabel(s)).not.toMatch(VENDORS);
    expect(sourceLabel("Murex MX.3")).toBe("Markets & treasury");
    expect(sourceLabel("unknown thing")).toBe("Other source");
  });
  it("sum every journal line by source, largest first", () => {
    const mix = sourceMix(flows);
    expect(mix.reduce((t, s) => t + s.lines, 0)).toBe(flows.reduce((t, f) => t + f.journals, 0));
    expect(mix.map((s) => s.lines)).toEqual([...mix.map((s) => s.lines)].sort((a, b) => b - a));
  });
});

describe("stage facts and telemetry come from the snapshot", () => {
  const facts = stageFacts(flows, overview);
  it("count statement lines, segments and gates", () => {
    expect(facts.mis).toBe(`${new Set(flows.map((f) => f.fs_line)).size} statement lines · ${new Set(flows.map((f) => f.segment)).size} segments`);
    expect(facts.gl).toContain(`${overview.gates.passed}/${overview.gates.total} gates pass`);
    expect(facts.land).toBe(`${overview.journals.count.toLocaleString("en-US")} journals landed`);
  });
  it("flags the journal outside lineage and the period movement", () => {
    const log = telemetry(flows, overview, runs);
    expect(log.some((l) => l.warn && /outside lineage/.test(l.text))).toBe(overview.journals.outside_lineage > 0);
    const [prev, last] = runs.slice(-2);
    expect(log.some((l) => l.who === "Consolidation" && l.text.startsWith(`${last.period} vs ${prev.period}`))).toBe(true);
  });
});

describe("workbench view in agent style", () => {
  const html = renderToStaticMarkup(<WorkbenchView flows={flows} overview={overview} runs={runs} />);
  it("draws ring agents, hand-off pills and every stage", () => {
    expect(html).toContain('class="wb-ring"');
    expect(html).toContain("wb-pill");
    expect(html).toContain("Reconcile source with GL · Verifier");
    for (const s of STAGES) expect(html).toContain(s.title.replace("&", "&amp;"));
  });
  it("shows no vendor names on screen", () => {
    expect(html).not.toMatch(VENDORS);
  });
  it("colours each stage from the agent palette", () => {
    expect(Object.values(STAGE_COLOR)).toEqual(["#38bdf8", "#2dd4bf", "#a78bfa", "#f5c542", "#fb923c", "#4ade80"]);
  });
});

describe("no pink anywhere in the console", () => {
  const PINK = /#f472b6|#e879f9|#ec4899|#db2777|#f0abfc|#d946ef|#c026d3|\bpink\b|\bmagenta\b|\bfuchsia\b/i;
  const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
  it("has no pink, magenta or fuchsia in src", () => {
    const hits = walk(join(__dirname, "../src")).filter((f) => /\.(tsx?|css)$/.test(f) && PINK.test(readFileSync(f, "utf8")));
    expect(hits).toEqual([]);
  });
});
