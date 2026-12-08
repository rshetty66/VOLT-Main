import { useEffect, useState } from "react";
import { errText } from "../netGuard";

/**
 * The sample books, for the products the warehouse snapshot holds no instrument for.
 *
 * Twelve products have events in the registry and nothing booked against them. Rather than
 * print "Design only" and stop, each one gets a book built from its own registry events and
 * those events' declared debit and credit accounts. The banner says sample, the seed is named,
 * and every journal in the drawer is balanced by construction.
 */

interface SummaryBook {
  prd_id: string;
  group: string;
  lob: string;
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
}

interface Summary {
  generated: string;
  seed: number;
  synthetic: boolean;
  note: string;
  source: string;
  totals: { products: number; instruments: number; journals: number; lines: number };
  books: SummaryBook[];
  warnings: string[];
}

interface JournalLine {
  account: string;
  account_name: string;
  dr: number;
  cr: number;
}

interface Book {
  prd_id: string;
  group: string;
  origin: string;
  seed: number;
  note: string;
  instruments: { instrument: string; event: string; transaction_event: string; archetype: string; notional: number; opened: string; status: string }[];
  journals: { journal: string; instrument: string; event: string; archetype: string; posted_on: string; purpose: string; lines: JournalLine[] }[];
  accounts: string[];
  fim_lines: string[];
  warnings: string[];
}

const num = (value: number) => value.toLocaleString();
const money = (value: number) =>
  value >= 1_000_000 ? `$${(value / 1_000_000).toFixed(2)}M` : `$${Math.round(value / 1000)}K`;

export function ProductBooks({ seedProduct }: { seedProduct?: string }) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string>("");
  const [book, setBook] = useState<Book | null>(null);
  const [loading, setLoading] = useState(false);
  const [showJournals, setShowJournals] = useState(false);

  useEffect(() => {
    void fetch("/api/gsib/product-books")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`sample books: HTTP ${r.status}`))))
      .then((body: Summary) => setSummary(body))
      .catch((e) => setError(errText(e)));
  }, []);

  useEffect(() => {
    if (!summary) return;
    const wanted = seedProduct && summary.books.some((row) => row.prd_id === seedProduct) ? seedProduct : "";
    if (wanted && wanted !== open) setOpen(wanted);
  }, [seedProduct, summary, open]);

  useEffect(() => {
    if (!open) {
      setBook(null);
      return;
    }
    setLoading(true);
    void fetch(`/api/gsib/product-books/${open}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`book ${open}: HTTP ${r.status}`))))
      .then((body: Book) => setBook(body))
      .catch((e) => setError(errText(e)))
      .finally(() => setLoading(false));
  }, [open]);

  if (error) return <p className="pv-error">{error}</p>;
  if (!summary) return <p className="pv-skeleton">Reading the sample books…</p>;

  return (
    <div className="sb">
      <p className="sb-banner">
        <span className="sb-chip">sample · seed {summary.seed}</span>
        {summary.note}
      </p>

      {summary.warnings.length > 0 && (
        <ul className="ra-warn" role="status">
          {summary.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}

      <div className="sb-totals">
        <span>
          <b>{summary.totals.products}</b> products with a sample book
        </span>
        <span>
          <b>{num(summary.totals.instruments)}</b> instruments
        </span>
        <span>
          <b>{num(summary.totals.journals)}</b> journals
        </span>
        <span>
          <b>{num(summary.totals.lines)}</b> lines
        </span>
        <span className="sb-src">{summary.source}</span>
      </div>

      <div className="sb-table-wrap">
        <table className="sb-table">
          <thead>
            <tr>
              <th scope="col">Product</th>
              <th scope="col">Group</th>
              <th scope="col" className="r">
                Instruments
              </th>
              <th scope="col" className="r">
                Journals
              </th>
              <th scope="col" className="r">
                Accounts
              </th>
              <th scope="col" className="r">
                FIM lines
              </th>
              <th scope="col" className="r">
                Events
              </th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {summary.books.map((row) => (
              <tr
                key={row.prd_id}
                className={row.prd_id === open ? "on" : ""}
                onClick={() => setOpen((current) => (current === row.prd_id ? "" : row.prd_id))}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setOpen((current) => (current === row.prd_id ? "" : row.prd_id));
                  }
                }}
              >
                <td className="mono">{row.prd_id}</td>
                <td title={row.note}>{row.group}</td>
                <td className="r">{num(row.totals.instruments)}</td>
                <td className="r">{num(row.totals.journals)}</td>
                <td className="r">{row.totals.accounts}</td>
                <td className="r">{row.totals.fim_lines}</td>
                <td className="r" title={`${row.totals.events_used} of ${row.totals.registry_events} bookable registry events used`}>
                  {row.totals.events_used}
                </td>
                <td>
                  <span className="pv-book-status sb-status">Sample</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {loading && <p className="pv-skeleton">Reading the book…</p>}

      {book && !loading && (
        <div className="sb-book">
          <div className="sb-book-head">
            <h4>
              {book.prd_id} · {book.group}
            </h4>
            <span className="sb-chip">sample · seed {book.seed}</span>
            <div className="sb-toggle">
              <button type="button" className={!showJournals ? "on" : ""} onClick={() => setShowJournals(false)}>
                Instruments
              </button>
              <button type="button" className={showJournals ? "on" : ""} onClick={() => setShowJournals(true)}>
                Journals
              </button>
            </div>
          </div>
          <p className="sb-book-note">{book.note}</p>
          <p className="sb-book-facts">
            Accounts {book.accounts.length}: <code>{book.accounts.join(" · ")}</code>
            {book.fim_lines.length > 0 && (
              <>
                {" "}
                · FIM {book.fim_lines.length}: <code>{book.fim_lines.join(" · ")}</code>
              </>
            )}
          </p>

          {!showJournals && (
            <div className="sb-table-wrap">
              <table className="sb-table">
                <thead>
                  <tr>
                    <th scope="col">Instrument</th>
                    <th scope="col">Event</th>
                    <th scope="col">Transaction event</th>
                    <th scope="col">Archetype</th>
                    <th scope="col" className="r">
                      Notional
                    </th>
                    <th scope="col">Opened</th>
                    <th scope="col">State</th>
                  </tr>
                </thead>
                <tbody>
                  {book.instruments.map((row) => (
                    <tr key={row.instrument}>
                      <td className="mono">{row.instrument}</td>
                      <td className="mono">{row.event}</td>
                      <td>{row.transaction_event}</td>
                      <td className="mono">{row.archetype}</td>
                      <td className="r">{money(row.notional)}</td>
                      <td>{row.opened}</td>
                      <td className="muted">{row.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {showJournals && (
            <div className="sb-table-wrap">
              <table className="sb-table">
                <thead>
                  <tr>
                    <th scope="col">Journal</th>
                    <th scope="col">Instrument</th>
                    <th scope="col">Event</th>
                    <th scope="col">Archetype</th>
                    <th scope="col">Purpose</th>
                    <th scope="col">Account</th>
                    <th scope="col">Name</th>
                    <th scope="col" className="r">
                      Dr
                    </th>
                    <th scope="col" className="r">
                      Cr
                    </th>
                    <th scope="col">Posted</th>
                  </tr>
                </thead>
                <tbody>
                  {book.journals.slice(0, 40).flatMap((journal) =>
                    journal.lines.map((line, index) => (
                      <tr key={`${journal.journal}-${line.account}-${index}`}>
                        <td className="mono">{index === 0 ? journal.journal : ""}</td>
                        <td className="mono">{index === 0 ? journal.instrument : ""}</td>
                        <td className="mono">{index === 0 ? journal.event : ""}</td>
                        <td className="mono">{index === 0 ? journal.archetype : ""}</td>
                        <td className="muted">{index === 0 ? journal.purpose : ""}</td>
                        <td className="mono">{line.account}</td>
                        <td>{line.account_name}</td>
                        <td className="r strong">{line.dr ? num(line.dr) : ""}</td>
                        <td className="r strong">{line.cr ? num(line.cr) : ""}</td>
                        <td className="muted">{index === 0 ? journal.posted_on : ""}</td>
                      </tr>
                    )),
                  )}
                </tbody>
              </table>
              {book.journals.length > 40 && (
                <p className="sb-more">Showing 40 of {book.journals.length} journals.</p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
