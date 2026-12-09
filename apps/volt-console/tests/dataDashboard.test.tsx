/** FIM dashboard: every panel is a sum or a group of Databricks rows; nothing is added. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DataDashboardView, groupSum, money, type DashboardData } from "../src/components/DataDashboard";
import type { Flow } from "../src/components/FimTrace";

const f = (segment: string, fs_line: string, journals: number, dr: number): Flow => ({ src: "S", arc: "A", event: "E", rule_dr: "1", rule_cr: "2", fpr: "F", domain: "Record to Report", line: "L", line4: "L4", account: "1", account_name: "a", fs_line, segment, product: "PRD-01", journals, dr });
const data: DashboardData = {
  overview: {
    generated: "2026-12-07 14:44", catalog: "workspace", source: "snapshot",
    products: { total: 26, posted: 14, uninstantiated: 12, instruments: 2160 },
    journals: { count: 8731, lines: 16317, outside_lineage: 1 },
    taxonomy: { fim_lines: 152, fim_lines_in_use: 77, rules: 84, domains: [] },
    fx: { lines: 5565, currencies: 12, difference: -64428, explained: -64428, residual: 0 },
    gates: { passed: 67, total: 67, byArea: { r2r: 19, close: 15 }, failures: [] },
    close: { latest: { period: "2026-03" }, tasks: [{ stage: "BD7", tasks: 3, complete: 2 }] },
    gaap: { rules: 28, material_rules: 28 },
  },
  coverage: [{ product: "PRD-05", group: "Residential Mortgage", lob: "Retail", events: 28, instruments: 200, journals: 1444, accounts: 20, fim_lines: 22, status: "POSTED" }],
  withheld: 14,
  flows: [f("corporate", "Cash", 10, 100), f("retail", "Loans", 5, 900), f("corporate", "Loans", 3, 50)],
  runs: [{ period: "2026-03", entities: 21, pre: 335022, elim: 71712, post: 263310, cta: 316424, status: "COMPLETE" }],
  fx: [{ currency: "CAD", lines: 265, functional: 1, expected: 1, actual: -8000000, difference: 0, residual: 0 }],
};

describe("FIM dashboard", () => {
  it("groups lineage rows without adding any figure", () => {
    expect(groupSum(data.flows, (x) => x.segment, (x) => x.journals)).toEqual([{ key: "corporate", value: 13 }, { key: "retail", value: 5 }]);
    expect(groupSum(data.flows, (x) => x.fs_line, (x) => x.dr)[0]).toEqual({ key: "Loans", value: 950 });
  });
  it("formats money compactly with sign", () => {
    expect(money(-8826337)).toBe("-8.8M");
    expect(money(263310)).toBe("263k");
  });
  it("shows the KPIs, flags what needs attention and says what the role withholds", () => {
    const html = renderToStaticMarkup(<DataDashboardView data={data} />);
    expect(html).toContain("14/26");
    expect(html).toContain("Databricks snapshot · workspace · 2026-12-07 14:44");
    expect(html).toMatch(/dd-kpi flag"><b>1<\/b><span>outside lineage/);
    expect(html).toContain("14 outside your role");
    expect(html).toContain("not balances");
    expect(html).toContain("no gate failing");
  });
});
