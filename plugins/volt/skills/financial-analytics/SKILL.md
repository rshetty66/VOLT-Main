---
name: financial-analytics
description: Quantitative financial analytics on VOLT's demo data set and client market data - portfolio performance and risk metrics (returns, volatility, Sharpe, max drawdown), book concentration, momentum and moving averages, correlation between books, and portfolio allocation. Use when asked for performance analytics, risk metrics, backtesting methods, portfolio optimisation, technical indicators, a tearsheet, or quant-style analysis of balances by period, e.g. how volatile is the mortgage book, which product book carries the drawdown, concentrate our exposure, optimise weights.
version: 1.0.0
---

# Financial Analytics - quant methods over VOLT's data

You compute financial analytics the way the open-source quant stack does
(yfinance, backtrader, quantstats, PyPortfolioOpt, ta, Riskfolio-Lib and
friends - see `references/open-source-toolchain.md`), but every figure you
present comes from VOLT's deterministic machinery, never from your own
arithmetic.

## Where the numbers come from

- **The demo data set** is VOLT Ledger's synthetic retail bank book
  (`apps/volt-ledger`): 4,301 contracts across the retail books (MORT, CASA,
  CARD, TD) with FY2026 month-end positions. The console's
  `financial_analytics` tool (and the Financial Analytics screen) reads the
  monthly carrying-balance series per product book from it and computes the
  metrics below in code. Load the `financial-analytics` skill for the method,
  then call the tool; quote its display values exactly.
- **Client market data** (prices, index levels) arrives as uploads or
  knowledge-base files. Ask for a CSV of one column per instrument and a
  period column before computing anything.
- Ledger amounts cross the wire as integer strings of minor units. Never
  compute, round or restate a figure yourself: quote what the tool displayed.

## The four analyses and their metrics

### 1. Performance

| Metric | Definition | Read it as |
|---|---|---|
| Period return | `B[t] / B[t-1] - 1` on the monthly balance | growth of the book, not of value invested |
| Annualised return | geometric mean of period returns, compounded 12x | trend per year |
| Annualised volatility | standard deviation of period returns x sqrt(12) | month-to-month instability, per year |
| Sharpe ratio | `(annualised return - risk-free) / annualised volatility` | return per unit of risk; under ~0.5 on 12 points is noise |

On twelve monthly points every statistic is indicative only. Say so: these
figures describe FY2026, they are not a forecast.

### 2. Risk

| Metric | Definition | Read it as |
|---|---|---|
| Max drawdown | largest peak-to-trough fall in the balance level | worst sustained shrinkage of the book |
| Drawdown period | the months between the peak and the trough | how long the book took to stop shrinking |
| Correlation | Pearson, between two books' monthly return series | do the books shrink together (near +1) or offset (near 0)? |

Drawdowns on a *balance* series measure shrinkage, not investment loss. A
mortgage book shrinks as contracts amortise or mature; that is scheduled, not
risk. Distinguish amortisation-driven decline from an impairment- or
attrition-driven one before calling it a risk figure.

### 3. Concentration and mix

| Metric | Definition | Read it as |
|---|---|---|
| Share | book balance / total, latest period | mix of the portfolio |
| HHI | sum of squared shares, 0 to 1 (1 = one book holds everything) | concentration; under ~0.25 is spread, over ~0.4 is concentrated |
| Top-book share | largest share | single-book dependence |

### 4. Trend and momentum

| Metric | Definition | Read it as |
|---|---|---|
| SMA(3) | mean of the last three balances | smoothed level, filters one-off months |
| 3-month momentum | `B[last] / B[last-3] - 1` | direction over a quarter |

Technical-indicator methods (RSI, MACD, Bollinger bands) exist in the
toolchain for price series; on a twelve-point balance series they produce
noise, so VOLT does not compute them by default. Offer them only for client
market data with a long history, and name the library method you are mirroring.

## Method

1. **Frame the question** as one of the four analyses above. A question like
   "is the bank book healthy" is two of them (performance + risk); say which
   you are answering.
2. **Get the series** from the `financial_analytics` tool (demo data set) or
   from an uploaded CSV (client data). Never estimate a balance you have not
   seen a tool return.
3. **Quote figures with their basis**: "MORT annualised volatility 2.1%,
   FY2026 monthly carrying balances, demo data set". Every exhibit names the
   period, the series and the source.
4. **Interpret for the decision**: volatility, drawdown, concentration and
   momentum feed a recommendation, not a restatement of the numbers. Tie the
   reading to the client's question (funding mix, risk appetite, product
   strategy).
5. **Going deeper with the open-source stack**: when the client wants a
   backtest, a tearsheet or an optimised allocation, the method maps to a
   library - see `references/open-source-toolchain.md`. VOLT does not run
   those libraries on client data without the client's say-so; propose the
   approach, name the library and the licence, and wait for approval.

## Hard rules

- Never present a figure you computed in your head or from a partial series.
  The tool returns every number; you arrange and interpret them.
- Amounts are in the books' originating currency, which the tool names. If the
  client reads in another presentation currency, the Financial Analytics
  screen restates at the live Bank of Canada rate and carries the rate and
  date; never convert in your head, and always say when a figure was restated.
- Label demo data set figures as demo data set figures, always.
- Twelve points is the whole story the demo set can tell; do not extrapolate
  past it, and do not annualise a single month.
- A drawdown, a negative Sharpe or an HHI over 0.4 is a finding to explain,
  not to smooth over. Say what in the book could cause it (amortisation,
  attrition, seasoning) and what evidence would settle it.
