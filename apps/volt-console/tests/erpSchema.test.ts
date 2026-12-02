import { describe, expect, it } from "vitest";
import { REF_SYSTEMS, refCatalogsFor } from "../src/erpSchema";
import { EXAMPLE_CONFIG, type SystemSlot } from "../src/designerView";

const slot = (kind: SystemSlot["kind"], name: string): SystemSlot => ({ kind, name, id: `${kind}:${name}` });

describe("erpSchema reference catalogs", () => {
  it("ships the five named platforms plus Coupa, each with tables in non-empty areas", () => {
    const ids = REF_SYSTEMS.map((r) => r.id);
    expect(ids).toEqual(expect.arrayContaining(["s4hana", "oracle-erp", "coupa", "workday", "oracle-epm", "workday-adaptive"]));
    for (const r of REF_SYSTEMS) {
      expect(r.tables.length).toBeGreaterThanOrEqual(5);
      for (const t of r.tables) {
        expect(t.name.length).toBeGreaterThan(0);
        expect(t.area.length).toBeGreaterThan(0);
        expect(t.note.length).toBeGreaterThan(0);
        expect(t.key.length).toBeGreaterThan(0);
        expect(t.landsIn.length).toBeGreaterThan(0);
      }
    }
  });

  it("maps subledger sources onto real FSDM tables and flags the missing ones as gaps", () => {
    const lands = REF_SYSTEMS.flatMap((r) => r.tables.flatMap((t) => t.landsIn));
    expect(lands).toContain("fsdm_f_invoice");
    expect(lands).toContain("fsi_d_party");
    const gaps = lands.filter((l) => l.startsWith("gap:"));
    expect(gaps.join(" ")).toMatch(/fsdm_d_fixed_asset/);
    expect(gaps.join(" ")).toMatch(/fsdm_f_purchase_order/);
  });

  it("matches the named systems by keyword, falling back to the kind's default catalog", () => {
    const cats = refCatalogsFor([
      slot("erp", "SAP S/4HANA"), slot("erp", "Oracle Fusion ERP"), slot("erp", "Workday Financials"),
      slot("epm", "Oracle EPBCS"), slot("epm", "Workday Adaptive Planning"), slot("erp_subs", "Coupa"),
    ]);
    const byName = (sys: string) => cats.find((c) => c.system === sys)?.catalog.id;
    expect(byName("SAP S/4HANA")).toBe("s4hana");
    expect(byName("Oracle Fusion ERP")).toBe("oracle-erp");
    expect(byName("Workday Financials")).toBe("workday");
    expect(byName("Oracle EPBCS")).toBe("oracle-epm");
    expect(byName("Workday Adaptive Planning")).toBe("workday-adaptive");
    expect(byName("Coupa")).toBe("coupa");
    for (const c of cats) expect(c.exact).toBe(true);
    // an unknown ERP still gets a catalog - the kind's default - and it is labeled as such
    const fallback = refCatalogsFor([slot("erp", "A system nobody knows")]);
    expect(fallback[0].catalog.id).toBe("oracle-erp");
    expect(fallback[0].exact).toBe(false);
  });

  it("matches the worked example's stack and skips unnamed or irrelevant slots", () => {
    const cats = refCatalogsFor(EXAMPLE_CONFIG.systems);
    const systems = cats.map((c) => c.system);
    expect(systems).toContain("Oracle Fusion ERP");
    expect(systems).toContain("Coupa");
    expect(systems).toContain("Oracle EPBCS");
    expect(systems).toContain("Oracle Fusion Fixed Assets");
    expect(systems).not.toContain("Databricks");
    expect(systems).not.toContain("Temenos Transact");
  });
});
