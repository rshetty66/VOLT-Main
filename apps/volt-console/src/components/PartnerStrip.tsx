import { useEffect, useState } from "react";
import { errText } from "../netGuard";
import { actorHeaders } from "../actor";

/**
 * The business partner's strip: product measures, with their provenance.
 *
 * The Experience layer said there was no embedded analytics for a business partner. This is it, and
 * it is deliberately narrow: counts that the warehouse coverage carries for all 26 products, and a
 * value only where a sample book exists. A product with no book shows "no book" rather than zero,
 * because a zero would read as a posted balance that is actually absent.
 *
 * The scope is the caller's, decided on the server: a role that may read one line of business gets
 * that line, and the strip says how many products it withheld.
 */

interface PartnerRow {
  product: string;
  group: string;
  lob: string;
  status: string;
  journals: number;
  instruments: number;
  events: number;
  accounts: number;
  fim_lines: number;
  posting_value: number | null;
  posting_value_basis: string;
  balanced: boolean | null;
}

interface PartnerView {
  audience: string;
  measures: { id: string; label: string; from: string; kind: string }[];
  rows: PartnerRow[];
  totals: Record<string, number | null>;
  counts: { products: number; withheld: number; with_value: number };
  scoped_to: string[];
  note: string;
  sources: string[];
}

type SortKey = "journals" | "instruments" | "events" | "accounts" | "fim_lines" | "posting_value";

const money = (value: number | null) =>
  value === null
    ? "no book"
    : value >= 1_000_000_000
      ? `$${(value / 1_000_000_000).toFixed(2)}bn`
      : value >= 1_000_000
        ? `$${(value / 1_000_000).toFixed(1)}m`
        : `$${Math.round(value).toLocaleString()}`;

const num = (value: number | null | undefined) => (value === null || value === undefined ? "—" : value.toLocaleString());

export function PartnerStrip({ onPick }: { onPick?: (product: string) => void }) {
  const [view, setView] = useState<PartnerView | null>(null);
  const [error, setError] = useState("");
  const [sort, setSort] = useState<SortKey>("journals");

  useEffect(() => {
    void fetch("/api/experience/partner", { headers: actorHeaders() })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(`partner: HTTP ${response.status}`))))
      .then((body: PartnerView) => setView(body))
      .catch((failure) => setError(errText(failure)));
  }, []);

  if (error) return <p className="pv-error">{error}</p>;
  if (!view) return <p className="pv-skeleton">Reading the product measures…</p>;

  const sorted = [...view.rows].sort((left, right) => {
    const a = left[sort] ?? -1;
    const b = right[sort] ?? -1;
    return Number(b) - Number(a) || left.product.localeCompare(right.product);
  });

  const header = (key: SortKey, label: string) => (
    <th scope="col" className="r">
      <button type="button" className={sort === key ? "on" : ""} onClick={() => setSort(key)}>
        {label}
      </button>
    </th>
  );

  return (
    <section className="ps" aria-label="Product measures">
      <div className="ps-head">
        <h2>Product measures · {view.audience}</h2>
        <span className="ps-scope">
          {view.counts.products} products · {view.counts.withheld > 0 ? `${view.counts.withheld} withheld by scope` : "nothing withheld"}
          {view.scoped_to.length > 0 ? ` · ${view.scoped_to.join(", ")}` : ""}
        </span>
      </div>

      {view.rows.length === 0 ? (
        <p className="ps-empty">No product is inside your scope, so there is nothing to read here.</p>
      ) : (
        <div className="ps-table">
          <table>
            <thead>
              <tr>
                <th scope="col">Product</th>
                <th scope="col">Line of business</th>
                <th scope="col">Evidence</th>
                {header("journals", "Journals")}
                {header("instruments", "Instruments")}
                {header("events", "Events")}
                {header("accounts", "Accounts")}
                {header("fim_lines", "FIM lines")}
                {header("posting_value", "Gross posting value")}
              </tr>
            </thead>
            <tbody>
              {sorted.map((row) => (
                <tr key={row.product}>
                  <td>
                    {onPick ? (
                      <button type="button" className="ps-pick" onClick={() => onPick(row.product)} title={`Open ${row.product}`}>
                        {row.product}
                      </button>
                    ) : (
                      row.product
                    )}
                    <span className="ps-group">{row.group}</span>
                  </td>
                  <td className="muted">{row.lob}</td>
                  <td>
                    <span className={`ps-status ${row.status.toLowerCase().replace(/[^a-z]+/g, "-")}`}>
                      {row.status === "POSTED" ? "posted" : row.status.toLowerCase()}
                    </span>
                  </td>
                  <td className="r">{num(row.journals)}</td>
                  <td className="r">{num(row.instruments)}</td>
                  <td className="r">{num(row.events)}</td>
                  <td className="r">{num(row.accounts)}</td>
                  <td className="r">{num(row.fim_lines)}</td>
                  <td className="r" title={row.posting_value_basis}>
                    {money(row.posting_value)}
                    {row.balanced === true && <span className="ps-bal" title="debits equal credits in this book">balanced</span>}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3}>
                  All {view.counts.products} in scope
                </td>
                <td className="r">{num(view.totals.journals)}</td>
                <td className="r">{num(view.totals.instruments)}</td>
                <td className="r">{num(view.totals.events)}</td>
                <td className="r">{num(view.totals.accounts)}</td>
                <td className="r">{num(view.totals.fim_lines)}</td>
                <td className="r">{money(view.totals.posting_value)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      <p className="ps-note">{view.note}</p>
      <p className="ps-src">
        {view.sources.map((source) => (
          <code key={source}>{source}</code>
        ))}
      </p>
    </section>
  );
}
