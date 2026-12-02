import { useEffect, useState } from "react";
import { ChartFrame } from "../charts/Visual";
import { screenPalette } from "../charts/palette";
import { linearScale, niceTicks } from "../charts/layout";
import { errText } from "../netGuard";

/**
 * Financial Analytics: the demo data set's product books (VOLT Ledger's synthetic retail
 * bank) through the server's deterministic quant engine (GET /api/ledger/analytics, the
 * same analyticsReport the financial_analytics tool returns). No figure is computed here:
 * the amounts arrive in minor units and the ratios in fractions, and the screen arranges
 * and labels them. Twelve FY2026 monthly closes describe the period; they are not a forecast.
 */

interface BookMetrics {
  product: string;
  balances: number[];
  latestMinor: number;
  share: number;
  totalReturn: number;
  annualisedReturn: number | null;
  annualisedVol: number | null;
  sharpe: number | null;
  maxDrawdown: number;
  drawdownPeak: string | null;
  drawdownTrough: string | null;
  sma3: number | null;
  momentum3: number | null;
  monthlyReturns: number[];
}

interface AnalyticsPayload {
  enabled?: boolean;
  error?: string;
  ledger?: string;
  /** The display currency of every amount: USD (originating) or CAD (restated). */
  currency?: string;
  /** The books' own currency; USD in the demo data set. */
  originatingCurrency?: string;
  /** Present when the amounts were restated (currency=CAD). */
  fx?: { rate: number; date: string; source: string };
  periods?: string[];
  books?: BookMetrics[];
  hhi?: number;
  correlations?: { a: string; b: string; r: number | null }[];
}

type Ccy = "USD" | "CAD";

/** Minor units (cents) to a compact figure in the display currency (CAD reads C$, the Bank of Canada convention). */
const fmtMinor = (ccy: Ccy, n: number) => {
  const d = n / 100;
  const abs = Math.abs(d);
  const body = `${abs >= 1e9 ? `${(abs / 1e9).toFixed(2)}B` : abs >= 1e6 ? `${(abs / 1e6).toFixed(2)}M` : abs >= 1e3 ? `${(abs / 1e3).toFixed(1)}K` : abs.toFixed(0)}`;
  return `${d < 0 ? "-" : ""}${ccy === "CAD" ? "C$" : "$"}${body}`;
};
const pct = (v: number | null) => (v === null ? "n/a" : `${(v * 100).toFixed(1)}%`);
const color = (i: number) => screenPalette().cats[i % screenPalette().cats.length];

export function FinancialAnalytics() {
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [error, setError] = useState("");
  const [ccy, setCcy] = useState<Ccy>("USD");

  useEffect(() => {
    void fetch(`/api/ledger/analytics${ccy === "CAD" ? "?currency=CAD" : ""}`)
      .then(async (r) => {
        const body = (await r.json().catch(() => ({}))) as AnalyticsPayload;
        if (!r.ok || body.error) throw new Error(body.error ?? `Could not load the analytics (${r.status})`);
        setData(body);
        setError("");
      })
      .catch((e) => setError(errText(e)));
  }, [ccy]);

  const periods = data?.periods ?? [];
  const books = [...(data?.books ?? [])].sort((a, b) => b.latestMinor - a.latestMinor);
  const dc = (data?.currency ?? "USD") as Ccy;
  const ready = !!data && !error && periods.length >= 3 && books.length > 0;

  if (error) {
    return (
      <div className="stack" style={{ maxWidth: 1000 }}>
        <Header />
        <div className="empty-state">{error}</div>
      </div>
    );
  }
  if (!data) return <div className="skeleton-page" />;
  if (!data.enabled) {
    return (
      <div className="stack" style={{ maxWidth: 1000 }}>
        <Header />
        <div className="empty-state">
          The Financial Analytics screen reads the VOLT Ledger demo data set. Configure VOLT_LEDGER_URL and VOLT_LEDGER_TOKEN to bring it to life - no figures are invented here.
        </div>
      </div>
    );
  }

  return (
    <div className="stack" style={{ maxWidth: 1000 }}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 8 }}>
        <Header />
        <div className="row" role="group" aria-label="Display currency" style={{ gap: 4 }}>
          <button className={`btn sm${dc === "USD" ? " primary" : ""}`} aria-pressed={dc === "USD"} onClick={() => setCcy("USD")}>USD</button>
          <button className={`btn sm${dc === "CAD" ? " primary" : ""}`} aria-pressed={dc === "CAD"} onClick={() => setCcy("CAD")}>CAD</button>
        </div>
      </div>
      {!ready ? (
        <div className="empty-state">The loaded model holds fewer than three monthly closes, so there is no series to analyse yet.</div>
      ) : (
        <>
          <div className="card stack">
            <div className="micro">Carrying balance by month, per product book</div>
            <ChartFrame name="quant-balances" render={(p) => <BalancesChart periods={periods} books={books} ccy={dc} p={p} />} />
            <div className="row" style={{ flexWrap: "wrap", gap: 12 }}>
              {books.map((b, i) => (
                <span key={b.product} className="micro">
                  <span aria-hidden="true" style={{ color: color(i), fontWeight: 700 }}>{String.fromCharCode(0x25cf)}</span> {b.product}
                </span>
              ))}
            </div>
            <div className="muted" style={{ fontSize: "var(--fs-3)" }}>
              FY2026 month-end carrying balances from the demo data set, VOLT Ledger ({data.ledger ?? "IFRS"}).{" "}
              {dc === "CAD" && data.fx
                ? `Restated from ${data.originatingCurrency ?? "USD"} at ${data.fx.rate.toFixed(4)} CAD/USD, ${data.fx.source}${data.fx.date ? `, ${data.fx.date}` : ""}; shares and ratios are unchanged.`
                : `Amounts in ${data.originatingCurrency ?? "USD"}, the books' originating currency.`}
            </div>
          </div>

          <div className="card stack">
            <div className="micro">Books at a glance</div>
            <div className="stats">
              {books.map((b) => (
                <Stat key={b.product} label={b.product} value={`${fmtMinor(dc, b.latestMinor)} (${(b.share * 100).toFixed(0)}%)`} />
              ))}
              <Stat label="Concentration (HHI)" value={(data.hhi ?? 0).toFixed(2)} />
            </div>
          </div>

          {books.map((b) => (
            <div className="card stack" key={b.product}>
              <div className="micro">{b.product} book</div>
              <div className="stats">
                <Stat label="Latest balance" value={fmtMinor(dc, b.latestMinor)} />
                <Stat label="Share of book" value={`${(b.share * 100).toFixed(1)}%`} />
                <Stat label="Total return" value={pct(b.totalReturn)} />
                <Stat label="Annualised return" value={pct(b.annualisedReturn)} />
                <Stat label="Annualised volatility" value={pct(b.annualisedVol)} />
                <Stat label="Sharpe (rf 0)" value={b.sharpe === null ? "n/a" : b.sharpe.toFixed(2)} />
                <Stat label="Max drawdown" value={pct(b.maxDrawdown)} />
                <Stat label="Drawdown" value={b.drawdownPeak && b.drawdownTrough ? `${b.drawdownPeak} to ${b.drawdownTrough}` : "none"} />
                <Stat label="SMA(3)" value={b.sma3 === null ? "n/a" : fmtMinor(dc, b.sma3)} />
                <Stat label="3-month momentum" value={pct(b.momentum3)} />
              </div>
            </div>
          ))}

          {!!data.correlations?.length && (
            <div className="card stack">
              <div className="micro">Correlation of monthly returns between books</div>
              <table className="table">
                <thead>
                  <tr>
                    <th aria-label="Books" />
                    {books.map((b) => <th key={b.product}>{b.product}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {books.map((a) => (
                    <tr key={a.product}>
                      <td>{a.product}</td>
                      {books.map((b) => {
                        const r = a.product === b.product ? 1 : data.correlations!.find((c) => (c.a === a.product && c.b === b.product) || (c.a === b.product && c.b === a.product))?.r;
                        return <td key={b.product}>{r === undefined || r === null ? "n/a" : r.toFixed(2)}</td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="muted" style={{ fontSize: "var(--fs-3)" }}>
                Near +1: the books move together. Near 0: independent. Negative: one grows as the other shrinks.
              </div>
            </div>
          )}

          <div className="muted" style={{ fontSize: "var(--fs-3)" }}>
            Method: the financial-analytics skill. On twelve monthly points every statistic describes FY2026 of the demo data set; it is not a forecast.
          </div>
        </>
      )}
    </div>
  );
}

function Header() {
  return (
    <div>
      <h1 className="page-title">Financial Analytics</h1>
      <p className="page-sub">
        Quant-style analytics on the demo data set: the product books' monthly carrying balances through the deterministic
        performance, risk, mix and correlation metrics the financial_analytics tool serves agents. Toggle the display
        currency above; USD is the books' originating currency, CAD restates at the live Bank of Canada rate.
      </p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat">
      <span className="micro">{label}</span>
      <span className="v">{value}</span>
    </div>
  );
}

function BalancesChart({ periods, books, ccy, p }: { periods: string[]; books: BookMetrics[]; ccy: Ccy; p: ReturnType<typeof screenPalette> }) {
  const width = 900;
  const height = 260;
  const pad = { left: 64, right: 12, top: 12, bottom: 24 };
  const series = books.map((b) => b.balances);
  const all = series.flat();
  if (!all.length || periods.length < 2) return null;
  const min = Math.min(...all);
  const max = Math.max(...all);
  const span = max - min || 1;
  const lo = min - span * 0.05;
  const hi = max + span * 0.05;
  const y = linearScale([lo, hi], [height - pad.bottom, pad.top]);
  const x = linearScale([0, periods.length - 1], [pad.left, width - pad.right]);
  return (
    <svg width={width} height={height} role="img" aria-label="Monthly carrying balance per product book">
      {niceTicks(lo, hi, 4).map((t) => (
        <g key={t}>
          <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} stroke={p.grid} strokeWidth="1" />
          <text x={pad.left - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill={p.muted}>{fmtMinor(ccy, t)}</text>
        </g>
      ))}
      {periods.map((m, i) => (i % 2 === 0 ? (
        <text key={m} x={x(i)} y={height - 6} textAnchor="middle" fontSize="11" fill={p.muted}>{m.slice(2)}</text>
      ) : null))}
      {series.map((line, i) => (
        <polyline
          key={books[i].product}
          fill="none"
          stroke={p.cats[i % p.cats.length]}
          strokeWidth="2"
          points={line.map((v, j) => `${x(j)},${y(v)}`).join(" ")}
        />
      ))}
    </svg>
  );
}
