/**
 * Sample books for the products the warehouse holds no instrument for.
 *
 * Twelve of the twenty-six products have no postings: the registry declares their events, but
 * nothing is booked. `knowledge/gsib/product_books.json` gives each of them a book built from
 * its own registry events and those events' declared debit and credit accounts, so the screen
 * has something to show without pretending the warehouse posted it.
 *
 * The payload is explicit about what it is: `synthetic: true`, a seed, and a note on every
 * book. The route refuses a product it has no book for rather than returning an empty shape,
 * because an empty book and no book look the same on a screen and mean different things.
 *
 *   GET /api/gsib/product-books        which products have a sample book, and the totals
 *   GET /api/gsib/product-books/:prdId one book: instruments, journals, accounts, FIM lines
 */
import fs from "node:fs";
import path from "node:path";
import express from "express";
import { fileURLToPath } from "node:url";

const DATA_FILE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "knowledge/gsib/product_books.json",
);

export type JournalLine = { account: string; account_name: string; dr: number; cr: number };

export type SampleJournal = {
  journal: string;
  instrument: string;
  event: string;
  archetype: string;
  posted_on: string;
  purpose: string;
  lines: JournalLine[];
};

export type SampleInstrument = {
  instrument: string;
  event: string;
  transaction_event: string;
  archetype: string;
  notional: number;
  opened: string;
  status: string;
};

export type SampleBook = {
  prd_id: string;
  group: string;
  lob: string;
  origin: "sample";
  synthetic: boolean;
  seed: number;
  note: string;
  totals: {
    instruments: number;
    journals: number;
    lines: number;
    accounts: number;
    fim_lines: number;
    events_used: number;
    registry_events: number;
  };
  accounts: string[];
  fim_lines: string[];
  instruments: SampleInstrument[];
  journals: SampleJournal[];
};

export type ProductBooks = {
  generated: string;
  as_of: string;
  seed: number;
  synthetic: boolean;
  currency: string;
  note: string;
  source: string;
  totals: { products: number; instruments: number; journals: number; lines: number };
  books: Record<string, SampleBook>;
  warnings: string[];
};

let snapshot: ProductBooks | null = null;
let attempted = false;
let loadError = "";

function load(): ProductBooks | null {
  if (attempted) return snapshot;
  attempted = true;
  try {
    snapshot = JSON.parse(fs.readFileSync(DATA_FILE, "utf8")) as ProductBooks;
  } catch (failure) {
    loadError = (failure as Error).message;
    console.warn(
      `[product-books] not loaded (${loadError}). Run databricks/wireframes/build_product_books.py to write ${DATA_FILE}.`,
    );
  }
  return snapshot;
}

export const productBooks = (): ProductBooks | null => load();

/** The one check that matters: a book's totals are the sums of its own rows. */
export function auditBook(book: SampleBook): string[] {
  const warnings: string[] = [];
  if (book.instruments.length !== book.totals.instruments) {
    warnings.push(`${book.prd_id}: ${book.totals.instruments} instruments claimed, ${book.instruments.length} present`);
  }
  if (book.journals.length !== book.totals.journals) {
    warnings.push(`${book.prd_id}: ${book.totals.journals} journals claimed, ${book.journals.length} present`);
  }
  const lines = book.journals.reduce((sum, journal) => sum + journal.lines.length, 0);
  if (lines !== book.totals.lines) {
    warnings.push(`${book.prd_id}: ${book.totals.lines} lines claimed, ${lines} present`);
  }
  for (const journal of book.journals) {
    const dr = journal.lines.reduce((sum, line) => sum + line.dr, 0);
    const cr = journal.lines.reduce((sum, line) => sum + line.cr, 0);
    if (dr !== cr) warnings.push(`${journal.journal} does not balance: ${dr} against ${cr}`);
  }
  const accounts = new Set(book.journals.flatMap((journal) => journal.lines.map((line) => line.account)));
  if (accounts.size !== book.totals.accounts) {
    warnings.push(`${book.prd_id}: ${book.totals.accounts} accounts claimed, ${accounts.size} used`);
  }
  return warnings;
}

export const productBooksRouter = () => {
  const router = express.Router();

  const requireSnapshot = (_req: express.Request, res: express.Response, next: express.NextFunction) => {
    const data = load();
    if (!data) {
      res.status(503).json({
        error: "Sample books not built",
        detail: "Run databricks/wireframes/build_product_books.py to write knowledge/gsib/product_books.json.",
        reason: loadError,
      });
      return;
    }
    next();
  };

  router.get("/product-books", requireSnapshot, (_req, res) => {
    const data = productBooks()!;
    const warnings = Object.values(data.books).flatMap(auditBook);
    res.json({
      generated: data.generated,
      as_of: data.as_of,
      seed: data.seed,
      synthetic: data.synthetic,
      currency: data.currency,
      note: data.note,
      source: data.source,
      totals: data.totals,
      books: Object.values(data.books).map((book) => ({
        prd_id: book.prd_id,
        group: book.group,
        lob: book.lob,
        note: book.note,
        totals: book.totals,
      })),
      warnings: [...data.warnings, ...warnings],
    });
  });

  router.get("/product-books/:prdId", requireSnapshot, (req, res) => {
    const data = productBooks()!;
    const key = String(req.params.prdId ?? "").trim().toUpperCase();
    const book = data.books[key];
    if (!book) {
      res.status(404).json({
        error: "No sample book for that product",
        product: key,
        known: Object.keys(data.books),
        detail: "A product with instruments in the warehouse snapshot has a real book instead.",
      });
      return;
    }
    res.json({
      ...book,
      seed: data.seed,
      currency: data.currency,
      warnings: [...data.warnings, ...auditBook(book)],
    });
  });

  return router;
};
