/** FIM pillar: trace a number hop by hop over the Databricks lineage flows. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FimTraceView, HOPS, nodesOf, traced, type Flow } from "../src/components/FimTrace";

const flow = (src: string, arc: string, account: string, fs: string, segment: string, journals: number, dr: number): Flow => ({
  src, arc, event: `${arc} event`, rule_dr: account, rule_cr: "999", fpr: "FPR-1", domain: "R2R", line: "L", line4: "L4",
  account, account_name: `acct ${account}`, fs_line: fs, segment, product: "PRD-01", journals, dr,
});
const flows = [
  flow("Murex", "DER", "110", "Cash", "corporate", 10, 100),
  flow("Murex", "DER", "130", "Derivatives", "corporate", 5, 0),
  flow("Calypso", "LOAN", "120", "Loans", "retail", 20, 500),
];

describe("FIM trace", () => {
  it("runs source to segment", () => {
    expect(HOPS.map((h) => h.label)).toEqual(["Source", "Event", "Posting rule", "Account", "FS line", "Segment"]);
  });
  it("narrows every hop to what connects to the picks", () => {
    expect(traced(flows, { segment: "corporate" })).toHaveLength(2);
    expect(traced(flows, { segment: "corporate", account: "110" })).toHaveLength(1);
    expect(traced(flows, {})).toHaveLength(3);
  });
  it("totals journals and Dr per node, largest first", () => {
    const src = nodesOf(flows, HOPS[0]);
    expect(src.map((n) => [n.key, n.journals, n.dr])).toEqual([["Calypso", 20, 500], ["Murex", 15, 100]]);
  });
  it("shows the rows behind a trace and flags journals outside lineage", () => {
    const overview = { generated: "g", catalog: "workspace", journals: { count: 8731, lines: 1, outside_lineage: 1 }, taxonomy: { fim_lines: 152, fim_lines_in_use: 77, rules: 84 }, gates: { passed: 67, total: 67 }, gaap: { rules: 28, material_rules: 28 } };
    const html = renderToStaticMarkup(<FimTraceView flows={flows} overview={overview} gaap={{ gates: [{ gate: "g", status: "PASS", detail: "" }] }} initialPicks={{ src: "Murex" }} />);
    expect(html).toContain("2 flows · 15 journals");
    expect(html).toContain('class="fim-flag"');
    expect(html).toContain("1/1 delta gates pass");
    expect(html).not.toContain("<td>Calypso</td>");
  });
});
