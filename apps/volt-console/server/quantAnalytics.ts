/**
 * Deterministic quant-style analytics over monthly balance series per product book.
 *
 * The Financial Analytics screen and the `financial_analytics` tool both run this
 * engine, so the figures an agent quotes and the figures the screen shows come from
 * the same code. The series come from VOLT Ledger's demo data set (the synthetic
 * retail bank: month-end carrying balances per product book, twelve FY2026 closes);
 * amounts arrive in minor units and stay in minor units. Every metric follows the
 * `financial-analytics` skill's definitions; on twelve monthly points each statistic
 * describes the period, it does not forecast.
 */

/** One book's monthly carrying balances in minor units, aligned to the report's periods. */
export interface BookSeries {
  product: string;
  balances: number[];
}

export interface BookMetrics {
  product: string;
  /** The monthly carrying balances the metrics were computed from, minor units. */
  balances: number[];
  /** Latest month-end carrying balance, minor units. */
  latestMinor: number;
  /** Share of the total book, latest month, 0-1. */
  share: number;
  /** Growth from first to last balance. */
  totalReturn: number;
  /** Geometric mean of monthly returns, compounded to a year. Null under 2 points. */
  annualisedReturn: number | null;
  /** Standard deviation of monthly returns x sqrt(12). Null under 3 points. */
  annualisedVol: number | null;
  /** (annualised return - risk-free) / annualised volatility, risk-free 0. Null with the vol. */
  sharpe: number | null;
  /** Largest peak-to-trough fall in the level, positive fraction. */
  maxDrawdown: number;
  /** The months of the drawdown's peak and trough, when a drawdown exists. */
  drawdownPeak: string | null;
  drawdownTrough: string | null;
  /** Mean of the last three balances, minor units. Null under 3 points. */
  sma3: number | null;
  /** Last balance over the balance three months back, minus 1. Null under 4 points. */
  momentum3: number | null;
  /** Monthly returns, periods.length - 1 of them, aligned from the second period. */
  monthlyReturns: number[];
}

export interface AnalyticsReport {
  periods: string[];
  books: BookMetrics[];
  /** Herfindahl-Hirschman index of the latest shares: 0 spread, 1 one book holds all. */
  hhi: number;
  /** Pearson correlation of monthly returns between every pair of books. */
  correlations: { a: string; b: string; r: number | null }[];
}

const r6 = (v: number) => Math.round(v * 1e6) / 1e6;

export function monthlyReturns(balances: number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < balances.length; i++) {
    const prev = balances[i - 1];
    if (prev === 0) out.push(0);
    else out.push(balances[i] / prev - 1);
  }
  return out;
}

function mean(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

function stdev(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
}

/** Largest peak-to-trough fall in the level, with the periods it ran peak to trough. */
export function maxDrawdown(balances: number[], periods: string[]):
    { drawdown: number; peak: string | null; trough: string | null } {
  let peak = balances[0] ?? 0;
  let peakAt = periods[0] ?? null;
  let worst = 0;
  let worstPeak: string | null = null;
  let worstTrough: string | null = null;
  for (let i = 0; i < balances.length; i++) {
    if (balances[i] > peak) {
      peak = balances[i];
      peakAt = periods[i] ?? null;
    }
    const dd = peak > 0 ? (peak - balances[i]) / peak : 0;
    if (dd > worst) {
      worst = dd;
      worstPeak = peakAt;
      worstTrough = periods[i] ?? null;
    }
  }
  return { drawdown: worst, peak: worst ? worstPeak : null, trough: worst ? worstTrough : null };
}

/** Pearson correlation of two equal-length series. Null under 3 points or a flat series. */
export function correlation(a: number[], b: number[]): number | null {
  if (a.length !== b.length || a.length < 3) return null;
  const sa = stdev(a);
  const sb = stdev(b);
  if (sa === 0 || sb === 0) return null;
  const ma = mean(a);
  const mb = mean(b);
  const cov = a.reduce((acc, x, i) => acc + (x - ma) * (b[i] - mb), 0) / (a.length - 1);
  return r6(cov / (sa * sb));
}

/** The report over every book: performance, risk, mix and cross-book correlation. */
export function analyticsReport(series: BookSeries[], periods: string[], riskFreeAnnual = 0): AnalyticsReport {
  const clean = series
    .map((s) => ({ product: s.product, balances: s.balances.map(Number).map((v) => (Number.isFinite(v) ? v : 0)) }))
    .filter((s) => s.balances.length === periods.length && s.balances.length > 0);
  const latest = clean.map((s) => s.balances[s.balances.length - 1] ?? 0);
  const total = latest.reduce((a, b) => a + b, 0);
  const books: BookMetrics[] = clean.map((s, i) => {
    const rets = monthlyReturns(s.balances);
    const annMean = rets.length
      ? Math.pow(Math.max(s.balances[0] > 0 ? s.balances[s.balances.length - 1] / s.balances[0] : 1, 1e-12), 12 / rets.length) - 1
      : null;
    const vol = rets.length >= 2 ? stdev(rets) * Math.sqrt(12) : null;
    const dd = maxDrawdown(s.balances, periods);
    return {
      product: s.product,
      balances: s.balances,
      latestMinor: latest[i],
      share: total > 0 ? r6(latest[i] / total) : 0,
      totalReturn: s.balances[0] > 0 ? r6(s.balances[s.balances.length - 1] / s.balances[0] - 1) : 0,
      annualisedReturn: annMean === null ? null : r6(annMean),
      annualisedVol: vol === null ? null : r6(vol),
      sharpe: vol && vol > 0 && annMean !== null ? r6((annMean - riskFreeAnnual) / vol) : null,
      maxDrawdown: r6(dd.drawdown),
      drawdownPeak: dd.peak,
      drawdownTrough: dd.trough,
      sma3: s.balances.length >= 3 ? Math.round(s.balances.slice(-3).reduce((a, b) => a + b, 0) / 3) : null,
      momentum3: s.balances.length >= 4 && s.balances[s.balances.length - 4] > 0
        ? r6(s.balances[s.balances.length - 1] / s.balances[s.balances.length - 4] - 1)
        : null,
      monthlyReturns: rets.map(r6),
    };
  });
  const hhi = r6(total > 0 ? books.reduce((a, b) => a + b.share ** 2, 0) : 0);
  const correlations: AnalyticsReport["correlations"] = [];
  for (let i = 0; i < books.length; i++) {
    for (let j = i + 1; j < books.length; j++) {
      correlations.push({ a: books[i].product, b: books[j].product, r: correlation(books[i].monthlyReturns, books[j].monthlyReturns) });
    }
  }
  return { periods, books, hhi, correlations };
}
