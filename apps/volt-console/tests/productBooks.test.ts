import express from "express";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { auditBook, productBooks, productBooksRouter } from "../server/productBooks";

const data = productBooks()!;

describe("the sample books", () => {
  it("exists, is synthetic, and says how it was made", () => {
    expect(data).toBeTruthy();
    expect(data.synthetic).toBe(true);
    expect(data.seed).toBe(20261208);
    expect(data.note.length).toBeGreaterThan(80);
    expect(data.source).toContain("25_Event_Catalogue.csv");
  });

  it("covers exactly the products with no instrument, and no others", () => {
    expect(data.totals.products).toBe(12);
    expect(Object.keys(data.books).sort()).toEqual(
      ["PRD-06", "PRD-08", "PRD-09", "PRD-10", "PRD-11", "PRD-12", "PRD-13", "PRD-15", "PRD-16", "PRD-17", "PRD-24", "PRD-26"].sort(),
    );
  });

  it("books every instrument under an event the product declares", () => {
    for (const book of Object.values(data.books)) {
      const events = new Set(book.instruments.map((row) => row.event));
      expect(events.size).toBeGreaterThan(1);
      for (const instrument of book.instruments) {
        expect(instrument.instrument.startsWith("INS-")).toBe(true);
        expect(instrument.notional).toBeGreaterThan(0);
        expect(instrument.event).toMatch(/^EVT-\d{4}$/);
        expect(["active", "matured"]).toContain(instrument.status);
      }
      for (const journal of book.journals) {
        expect(book.instruments.some((row) => row.instrument === journal.instrument)).toBe(true);
        expect(journal.event).toMatch(/^EVT-\d{4}$/);
      }
    }
  });

  it("balances every journal to the cent", () => {
    for (const book of Object.values(data.books)) {
      for (const journal of book.journals) {
        const dr = journal.lines.reduce((sum, line) => sum + line.dr, 0);
        const cr = journal.lines.reduce((sum, line) => sum + line.cr, 0);
        expect(dr).toBe(cr);
        expect(dr).toBeGreaterThan(0);
        expect(journal.lines.length).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it("reports totals that are the sums of its own rows", () => {
    for (const book of Object.values(data.books)) {
      expect(auditBook(book)).toEqual([]);
      expect(book.totals.instruments).toBe(book.instruments.length);
      expect(book.totals.journals).toBe(book.journals.length);
      const accounts = new Set(book.journals.flatMap((journal) => journal.lines.map((line) => line.account)));
      expect(book.totals.accounts).toBe(accounts.size);
    }
  });

  it("audits a book that does not add up", () => {
    const book = data.books["PRD-06"];
    const broken = {
      ...book,
      totals: { ...book.totals, instruments: book.totals.instruments + 3, journals: 1 },
      journals: [{ ...book.journals[0], lines: [{ ...book.journals[0].lines[0], dr: 1 }, { ...book.journals[0].lines[1], cr: 2 }] }],
    };
    const warnings = auditBook(broken);
    expect(warnings.some((w) => w.includes("instruments claimed"))).toBe(true);
    expect(warnings.some((w) => w.includes("does not balance"))).toBe(true);
  });
});

describe("the sample book routes", () => {
  const withServer = async (run: (base: string) => Promise<void>) => {
    const app = express();
    app.use("/api/gsib", productBooksRouter());
    const server = app.listen(0);
    const { port } = server.address() as AddressInfo;
    try {
      await run(`http://127.0.0.1:${port}`);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  };

  it("lists the books with no warnings against itself", async () => {
    await withServer(async (base) => {
      const body = await (await fetch(`${base}/api/gsib/product-books`)).json();
      expect(body.books.length).toBe(12);
      expect(body.warnings).toEqual([]);
      expect(body.totals.instruments).toBe(149);
    });
  });

  it("serves one book, and refuses a product it has none for", async () => {
    await withServer(async (base) => {
      const one = await (await fetch(`${base}/api/gsib/product-books/PRD-09`)).json();
      expect(one.prd_id).toBe("PRD-09");
      expect(one.instruments.length).toBeGreaterThan(0);
      expect(one.journals.length).toBeGreaterThan(0);
      expect(one.origin).toBe("sample");
      expect(one.warnings).toEqual([]);

      const missing = await fetch(`${base}/api/gsib/product-books/PRD-05`);
      expect(missing.status).toBe(404);
      const body = await missing.json();
      expect(body.detail).toContain("real book");
    });
  });
});
