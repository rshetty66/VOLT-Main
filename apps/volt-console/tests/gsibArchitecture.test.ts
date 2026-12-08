import { describe, expect, it } from "vitest";
import { gsibExplorer, productArchitecture } from "../server/gsibExplore";

/**
 * The product view's five layer bands. The contract these tests protect: a band can only
 * show a value the product's own events carry, and the chips behind it must be that
 * product's events, so a click on a chip filters to events that are really in the band.
 */
const registry = gsibExplorer();
const productIds = registry.products.map((p) => p.prdId);

describe("productArchitecture", () => {
  it("returns undefined for a product that is not in the registry", () => {
    expect(productArchitecture(registry, "PRD-99")).toBeUndefined();
  });

  it("every product carries all five bands, in flow order", () => {
    for (const prdId of productIds) {
      const arch = productArchitecture(registry, prdId)!;
      expect(arch.bands.map((b) => b.bandId)).toEqual(["source", "contract", "engine", "ledger", "consume"]);
      expect(arch.totalEvents).toBeGreaterThan(0);
    }
  });

  it("partitions each product's events exactly once across the non-consumer bands", () => {
    // Every event has one source system, one process area, one archetype and one class, so
    // those four bands must each sum to the product's event count. Consumers are many-to-one.
    for (const prdId of productIds) {
      const arch = productArchitecture(registry, prdId)!;
      for (const band of arch.bands.filter((b) => b.bandId !== "consume")) {
        const summed = band.chips.reduce((n, c) => n + c.events, 0);
        expect({ prdId, band: band.bandId, summed }).toEqual({ prdId, band: band.bandId, summed: arch.totalEvents });
      }
      const seen = new Set(arch.bands.filter((b) => b.bandId !== "consume").flatMap((b) => b.chips.flatMap((c) => c.evtIds)));
      expect(seen.size).toBe(arch.totalEvents);
    }
  });

  it("only ever cites events of the product it was asked about", () => {
    const own = new Set(registry.events.filter((e) => e.prdId === "PRD-05").map((e) => e.evtId));
    const arch = productArchitecture(registry, "PRD-05")!;
    for (const evtId of arch.bands.flatMap((b) => b.chips.flatMap((c) => c.evtIds))) expect(own.has(evtId)).toBe(true);
  });

  it("lets one event feed several consumers", () => {
    // Consumers are the one many-to-one band: a posted journal is read by more than one book.
    const arch = productArchitecture(registry, "PRD-05")!;
    const consume = arch.bands.find((b) => b.bandId === "consume")!;
    const summed = consume.chips.reduce((n, c) => n + c.events, 0);
    expect(summed).toBeGreaterThan(arch.totalEvents);
    expect(consume.chips.map((c) => c.key)).toContain("gl");
    expect(consume.chips.map((c) => c.key)).toContain("reg");
  });

  it("counts every chip from the events behind it", () => {
    for (const band of productArchitecture(registry, "PRD-25")!.bands) {
      for (const chip of band.chips) {
        expect(chip.events).toBe(chip.evtIds.length);
        expect(chip.label.length).toBeGreaterThan(0);
      }
      // biggest first, so the band leads with what dominates the product
      const counts = band.chips.map((c) => c.events);
      expect([...counts].sort((a, b) => b - a)).toEqual(counts);
    }
  });

  it("labels the ledger classes from the workbook's own codes", () => {
    const ledger = productArchitecture(registry, "PRD-25")!.bands.find((b) => b.bandId === "ledger")!;
    const pl = ledger.chips.find((c) => c.key === "PL");
    expect(pl?.detail).toBe("Profit & loss");
    expect(ledger.chips.find((c) => c.key === "OCI")?.detail).toBe("Other comprehensive income");
  });
});
