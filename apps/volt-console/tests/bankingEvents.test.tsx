/** Banking > Business events, Accounting events, Data lineage (wireframes v8 then v19, Rakesh 2026-12-10). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { TraceExplorerView } from "../src/components/FimTraceExplorer";
import { describe, expect, it } from "vitest";
import { accountsHit, balanceColumns, businessEvents, eventMap, eventPath, filterRows, lineageStages, options, postingRules, rulesCarrying, sankeyLayout, stageNodes, traceColumn, wrapLabel } from "../shared/bankingEvents";
import { AccountingEventsView, BusinessEventsView, sourceColours, toRows, type BankingData } from "../src/components/BankingEvents";

const snap = JSON.parse(readFileSync(join(__dirname, "../server/knowledge/finance/finance.json"), "utf8"));
const rows = toRows(snap.lineage.flows, snap.coverage.rows);
const data: BankingData = { generated: snap.generated, rows, stages: null, gates: snap.events.gates, outside: snap.lineage.journals_outside_lineage, accounts: snap.lineage.accounts };
const VENDORS = /temenos|tsys|murex|peoplesoft|obiee|calypso|oracle|\bsap\b/i;

describe("business and accounting events from the lineage rows", () => {
  it("groups the snapshot into its events and posting rules, journals adding up", () => {
    const total = rows.reduce((t, r) => t + r.journals, 0);
    const ev = businessEvents(rows);
    const ru = postingRules(rows);
    expect(ev.length).toBe(new Set(snap.lineage.flows.map((f: { event: string }) => f.event)).size);
    expect(ru.length).toBe(new Set(snap.lineage.flows.map((f: { fpr: string }) => f.fpr)).size);
    expect(ev.reduce((t, e) => t + e.journals, 0)).toBe(total);
    expect(ru.reduce((t, r) => t + r.journals, 0)).toBe(total);
    expect(ev[0].journals).toBeGreaterThanOrEqual(ev[1].journals);
  });

  it("filters on any column and on free text", () => {
    const cards = filterRows(rows, { src: "Cards", segment: "retail" });
    expect(cards.length).toBeGreaterThan(0);
    expect(cards.every((r) => r.src === "Cards" && r.segment === "retail")).toBe(true);
    expect(filterRows(rows, { q: "write-off" }).every((r) => JSON.stringify(r).toLowerCase().includes("write-off"))).toBe(true);
    expect(filterRows(rows, {}).length).toBe(rows.length);
    expect(options(rows, "src")).toContain("Core banking");
    expect(accountsHit(cards)).toBeGreaterThan(0);
  });

  it("names source systems by what they do, never by vendor", () => {
    expect(options(rows, "src").join(" ")).not.toMatch(VENDORS);
    for (const html of [renderToStaticMarkup(<BusinessEventsView data={data} />), renderToStaticMarkup(<AccountingEventsView data={data} />)]) {
      expect(html).not.toMatch(VENDORS);
    }
  });
});

describe("v19: events are visual, every event named (Rakesh 2026-12-10: \"I cannot see half\")", () => {
  const events = new Set(rows.map((r) => r.event));
  const total = rows.reduce((t, r) => t + r.journals, 0);

  it("event map names every event once, grouped by accounting line, journals adding up", () => {
    const m = eventMap(rows);
    expect(m.length).toBe(new Set(rows.map((r) => r.line)).size);
    const names = m.flatMap((g) => g.events.map((e) => e.event));
    expect(new Set(names).size).toBe(names.length);
    expect(names.length).toBe(m.reduce((t, g) => t + g.events.length, 0));
    expect(m.reduce((t, g) => t + g.journals, 0)).toBe(total);
    expect(m[0].journals).toBeGreaterThanOrEqual(m[1].journals);
  });

  it("balances groups over columns without losing any", () => {
    const m = eventMap(rows);
    const cols = balanceColumns(m, 4);
    expect(cols).toHaveLength(4);
    expect(cols.flat()).toHaveLength(m.length);
    const h = cols.map((c) => c.reduce((t, g) => t + g.events.length + 1.5, 0));
    expect(Math.max(...h) - Math.min(...h)).toBeLessThanOrEqual(Math.max(...m.map((g) => g.events.length)) + 1.5);
  });

  it("business events page draws every event in the map, in its source colour", () => {
    const html = renderToStaticMarkup(<BusinessEventsView data={data} />);
    expect(html.match(/class="bm-ev/g)).toHaveLength(events.size);
    expect(html).not.toMatch(/<table/);
    // Rakesh 2026-12-12: the posting chain lives on Ledger design only; this inspector says who raises the event.
    expect(html).not.toContain("How it posts");
    expect(html).toContain("Raised by");
    expect(html).toContain("Products using it");
    expect(html).toMatch(/Rows behind &quot;/);
    const c = sourceColours(rows);
    expect(c.size).toBe(new Set(rows.map((r) => r.src)).size);
    expect([...c.values()].join(" ")).not.toMatch(/#(f472b6|e879f9|de7fa0|ec4899|d946ef)/i);
  });

  it("an event's path names the debit and credit accounts from the data", () => {
    const p = eventPath(rows, "Loan repayment")!;
    expect(p.journals).toBe(rows.filter((r) => r.event === "Loan repayment").reduce((t, r) => t + r.journals, 0));
    expect(p.dr).toBeTruthy();
    expect(p.drName).toBe(rows.find((r) => r.account === p.dr)?.account_name ?? "");
    expect(p.segments.reduce((t, s) => t + s.journals, 0)).toBe(p.journals);
    expect(eventPath(rows, "no such event")).toBeNull();
  });

  it("the sankey keeps the top n events and conserves journals at every column", () => {
    const sk = sankeyLayout(rows, 12, 600);
    expect(sk.shown).toBe(12);
    expect(sk.events).toBe(events.size);
    const byCol = [0, 1, 2].map((c) => sk.nodes.filter((x) => x.col === c).reduce((t, x) => t + x.value, 0));
    expect(byCol[1]).toBe(byCol[0]);
    expect(byCol[2]).toBe(byCol[0]);
    for (const c of [0, 1, 2]) expect(Math.max(...sk.nodes.filter((x) => x.col === c).map((x) => x.y + x.h))).toBeLessThanOrEqual(600.5);
    const out = sk.links.filter((l) => l.col === 0).reduce((t, l) => t + l.value, 0);
    expect(out).toBe(byCol[0]);
  });

  it("accounting events page is a sankey with domain chips, not a table", () => {
    const html = renderToStaticMarkup(<AccountingEventsView data={data} />);
    expect(html).toContain('class="sk"');
    expect(html).not.toMatch(/<table/);
    expect(html.match(/class="bv-chip/g)).toHaveLength(new Set(rows.map((r) => r.domain)).size);
    expect(html).toContain("Posting (T-account)");
  });

  it("trace columns put this path's values first", () => {
    const traced = rows.filter((r) => r.event === "Loan repayment");
    const col = traceColumn(rows, "fpr", traced, 5);
    const on = col.filter((x) => x.on);
    expect(on.length).toBe(new Set(traced.map((r) => r.fpr)).size);
    expect(col.slice(0, on.length).every((x) => x.on)).toBe(true);
    expect(col.length + (col.more ?? 0)).toBe(new Set(rows.map((r) => r.fpr)).size);
  });
});

describe("FIM & lineage stages come from the data, not a fixed architecture", () => {
  it("uses the lineage columns in order, and the snapshot's own stage list when it has one", () => {
    expect(lineageStages(rows).map((s) => s.label)).toEqual(["Source system", "Business event", "Posting rule", "GL account", "FIM line", "Statement line", "Segment"]);
    expect(lineageStages(rows, [{ key: "event", label: "Event" }, { key: "segment", label: "Seg" }, { key: "nope", label: "Missing" }]).map((s) => s.label)).toEqual(["Event", "Seg"]);
  });

  it("marks the traced path in every stage", () => {
    const traced = rows.filter((r) => r.event === "Loan repayment");
    const nodes = stageNodes(rows, "fpr", traced);
    expect(nodes.filter((n) => n.on).map((n) => n.value).sort()).toEqual([...new Set(traced.map((r) => r.fpr))].sort());
  });

  it("draws no FSDF or accounting hub box on any Banking page", () => {
    const html = renderToStaticMarkup(<TraceExplorerView data={data} />);
    expect(html).not.toMatch(/FSDF|accounting hub|rules engine/i);
    for (const f of ["BankingEvents.tsx", "FimPillar.tsx", "FimTraceExplorer.tsx", "OperatingModel.tsx"]) {
      const src = readFileSync(join(__dirname, "../src/components", f), "utf8");
      expect(src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ""), f).not.toMatch(/FSDF|Accounting hub|Accounting rules engine/);
    }
  });
});

describe("board-ready events pages (spec screen 2, 2026-12-11)", () => {
  const snap2 = JSON.parse(readFileSync(join(__dirname, "../server/knowledge/finance/finance.json"), "utf8"));
  const d: BankingData = { generated: "2026-12-07 14:44", rows: toRows(snap2.lineage.flows, snap2.coverage.rows), stages: null, gates: [], outside: 1, accounts: 102 };

  it("leads each page with a one-sentence headline carrying its main number", () => {
    // A business message, never a count of events or journals (Rakesh 2026-12-12).
    const be = renderToStaticMarkup(<BusinessEventsView data={d} />);
    expect(be).toMatch(/<h1 class="bd-headline">[^<]+ raises \d+% of the bank&#x27;s accounting activity; [^<]+ is the busiest business event, on the [^<]+ line\.<\/h1>/);
    const ae = renderToStaticMarkup(<AccountingEventsView data={d} />);
    expect(ae).toMatch(/<h1 class="bd-headline">\d+ posting rules land on \d+ of 102 GL accounts; [^<]+ takes the largest share of activity \(\d+%\)\.<\/h1>/);
    for (const h of [be, ae]) expect(h.match(/<h1[^>]*>[^<]*<\/h1>/)![0]).not.toMatch(/\d[\d,]* (journals|business events)/);
  });

  it("gives every KPI a so-what and offers the smaller events as one expandable row", () => {
    const html = renderToStaticMarkup(<AccountingEventsView data={d} />);
    expect(html).toMatch(/of \d+ carry 80% of activity/);
    expect(html).toContain("A journal has no posting rule");
    expect(html).toContain("Show all events");
    expect(html).not.toMatch(/>Journals<|>Business events<\/small>/);
    expect(html).not.toContain("…");
  });

  it("wraps chart labels instead of cutting them, and counts the rules that carry most journals", () => {
    expect(wrapLabel("440170 Gain / loss on loan sales and derecognition", 24)).toEqual(["440170 Gain / loss on", "loan sales and", "derecognition"]);
    expect(wrapLabel("short", 24)).toEqual(["short"]);
    const n = rulesCarrying(d.rows);
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThanOrEqual(new Set(d.rows.map((r) => r.fpr)).size);
  });
});
