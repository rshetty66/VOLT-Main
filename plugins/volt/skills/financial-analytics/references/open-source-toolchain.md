# The open-source financial analytics toolchain

Twenty repositories cover most quant-financial work in Python. VOLT mirrors
their methods deterministically (see SKILL.md); when an engagement needs the
libraries themselves, this is the map. Licences are summarised from memory
and marked unverified: check each repo's LICENSE file before vendoring or
running any of this code on client data.

## Data access

| Repo | Licence (unverified) | What it does | Use in VOLT when |
|---|---|---|---|
| `ranaroussi/yfinance` | Apache-2.0 | Yahoo Finance market data downloader | the client wants market prices or index levels alongside their book |
| `cuemacro/findatapy` | Apache-2.0 | market data library over many vendors, with a unified API | a multi-source market data pipeline, not just one feed |

## Backtesting and event-driven trading

| Repo | Licence (unverified) | What it does | Use in VOLT when |
|---|---|---|---|
| `mementum/backtrader` | GPL-3.0 | event-driven backtester, indicators, brokers | strategy or rule backtests over price history |
| `quantopian/zipline` | Apache-2.0 | the Quantopian backtester (archived; `zipline-reloaded` is the maintained fork) | factor-style backtests; prefer zipline-reloaded for new work |
| `tradytics/eiten` | MIT | statistical arbitrage portfolio construction (EMA, HRP, mean-variance) | demonstrating statistical arb concepts on client data |
| `je-suis-tm/quant-trading` | MIT | fifty-plus quant trading strategies, plain Python | illustrating a specific strategy class, cheaply and readably |

## Performance and risk analytics

| Repo | Licence (unverified) | What it does | Use in VOLT when |
|---|---|---|---|
| `ranaroussi/quantstats` | MIT | portfolio tearsheets: Sharpe, Sortino, drawdowns, monthly tables | a client-facing tearsheet from a returns series |
| `quantopian/pyfolio` | Apache-2.0 | Jupyter tearsheets for factor portfolios (archived) | factor analysis in notebooks, not new client work |
| `quantopian/alphalens` | Apache-2.0 | factor signal analysis (IC, quantile returns) | validating a signal before it enters a backtest |
| `pmorissette/ffn` | Apache-2.0 | financial functions: metrics, correlation, heatmaps, walk-forward | quick multi-asset performance and correlation work |
| `pmorissette/bt` | Apache-2.0 | flexible backtesting built on ffn, tree of algos | allocation-strategy backtests with rebalancing rules |

## Portfolio construction

| Repo | Licence (unverified) | What it does | Use in VOLT when |
|---|---|---|---|
| `robertmartin8/PyPortfolioOpt` | MIT | mean-variance, HRP, Black-Litterman, efficient frontiers | optimised weights from expected returns and covariance |
| `dcajasn/Riskfolio-Lib` | BSD-3-Clause | optimisation on many risk measures (CVaR, MAD, worst-case) | risk-measure-based allocation beyond variance |
| `google/tf-quant-finance` | Apache-2.0 | TensorFlow pricing, curves, PDEs, stochastic processes | high-performance pricing or deep-learning finance research |

## Technical indicators

| Repo | Licence (unverified) | What it does | Use in VOLT when |
|---|---|---|---|
| `ta-lib/ta-lib-python` | BSD | the TA-Lib C library bindings: 150+ indicators | the standard indicator set, needs the C library |
| `bukosabino/ta` | MIT | pure-Python technical indicators on DataFrames | indicators without a C dependency |
| `diamondkinetics/finta` | MIT | pandas indicators, 80+ functions (archived) | lightweight indicator work; unmaintained, cite that |

## Instrument and pricing analytics

| Repo | Licence (unverified) | What it does | Use in VOLT when |
|---|---|---|---|
| `domokane/FinancePy` | - | fixed-income pricing: curves, bonds, swaps, options | bond and swap pricing alongside the ledger's positions |
| `OpenBB-finance/OpenBBTerminal` | AGPL-3.0 | investment research platform (terminal renamed OpenBB) | interactive research workflows; AGPL is contagious, keep it out of client deliverables |

## Visualisation

| Repo | Licence (unverified) | What it does | Use in VOLT when |
|---|---|---|---|
| `matplotlib/mplfinance` | BSD-3 | matplotlib financial charts: candlesticks, volume, styles | price-series exhibits; VOLT's own charts cover balance series |

## Rules of engagement

- Never run a library on client data without the client's explicit approval,
  and name the library and its licence in the proposal.
- Archived repos (zipline, pyfolio, alphalens, finta, OpenBBTerminal as a
  terminal) are cited as such; prefer maintained forks (`zipline-reloaded`).
- Any figure a library produces still travels through VOLT's evidence rules:
  source, period, series, demo-or-client label.
- GPL and AGPL libraries are method references in VOLT: read the approach,
  implement the metric in VOLT's deterministic tools, do not vendor the code.
