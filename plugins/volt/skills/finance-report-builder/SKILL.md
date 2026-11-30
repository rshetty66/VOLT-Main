---
name: finance-report-builder
description: Finance report builder for financial services (banks, insurers, credit unions, pension funds, asset managers, capital markets and payments firms). Use when someone asks, in any words, for a financial, statutory, regulatory or management report (balance sheet, income statement, trial balance, flux review, ECL or allowance roll-forward, LCR, NSFR, CSM or risk adjustment roll-forward, AUM roll-forward, management pack, budget vs actual) or asks which reports a finance function produces. Picks the report from the 291-report inventory and generates it on the fly from supplied data with the report_inventory and build_report tools.
---

# Finance report builder

## When to Use

The person names a report, a report number from the inventory, a category ("treasury reports", "OSFI returns") or a
goal ("show me the CSM movement for Q3", "is our LCR above 100%?"), or asks what reports a bank, insurer or asset
manager runs, who owns them, or which ones VOLT can produce.

## How It Works

1. Find the report with `report_inventory`: by `id` (1 to 291), by plain words or an acronym in `query`, or by
   `category` (A to L). It returns the definition, frequency, audience, typical source, ERP and platform tools, the
   VOLT agents that produce it, the inputs it needs and, for regulatory reports, the caveat.
2. If the report has a template (`build: generate with build_report`), gather the figures from the person's message
   or the files attached to this message only. Use the knowledge base only if the request asks for it. Never make up,
   estimate or round a figure, and never fill a missing field.
3. Call `build_report` with `report_id`, `client`, `period`, `format` (xlsx unless the person asks for html, pdf, docx
   or csv), `data` in the shape of `inputs_needed`, and `data_source` naming where the figures came from. Currency is
   CAD and the basis IFRS unless the person says otherwise.
4. If figures are missing, ask once for exactly what `inputs_needed` lists, and offer a blank template meanwhile
   (`build_report` with no `data`). Say plainly that it is a template, not a report.
5. The tool computes every total, ratio and check. If it returns errors, fix the data shape and call again. Same
   error twice: stop and say what blocks it. Report any check that did not pass (a statement that does not balance,
   a roll-forward that does not tie, an LCR below 100%) in the reply; never hide it.
6. A report without a template: give its definition, the inputs it needs, its source systems, the agents that
   produce it and the gap note. If the person supplied figures and wants a file, lay it out with `create_file` and
   say it was drafted from supplied data without VOLT's computed checks. For depth, consult the agents listed.
7. Regulatory form names (FR Y-9C, FFIEC Call Report, FR 2052a, OSFI LAR, LICAT, BCAR and others) and run-off rates,
   haircuts and factors change: carry the caveat and ask the person to confirm the rates against the current
   instructions for their jurisdiction and filer size. The tool uses the Basel defaults only for HQLA haircuts and
   caps; every rate and factor comes from the person.

## Templates

| Report | Type |
| --- | --- |
| 1 Balance sheet, 2 Income statement | Statement from trial balance rows |
| 18 Consolidated TB, 19 Legal-entity TB | Trial balance with debit and credit check |
| 33 Flux review | Period over period with thresholds and explanations |
| 43 Fixed assets, 44 Leases, 46 Allowance for credit losses, 210 Provision movement, 239 CSM, 240 Risk adjustment, 263 AUM | Roll-forward with tie-out to reported closing |
| 95 Management pack, 96 Budget vs actual, 97 Forecast vs actual vs prior year | Variance with KPIs |
| 165 LCR, 175 OSFI LCR return | HQLA with Basel caps, net outflows with 75% inflow cap |
| 166 NSFR | ASF over RSF |

## Examples

- "Build the LCR for Northshore Bank, October 2026, from the attached schedule" becomes `report_inventory`
  query "LCR", then `build_report` 165 with hqla, outflows and inflows from the file.
- "What treasury reports should a credit union run monthly?" becomes `report_inventory` category "D".
- "IFRS 17 CSM roll-forward for Q3" with no figures: ask for opening, movements and reported closing, and offer the
  blank template.

## Pitfalls

- Report what was generated versus what is a template; the file's subtitle and notes say which.
- No consulting-firm names in any file. Platform names (SAP, Oracle, Workiva and others) are fine.
- The inventory is a research-based reference list, not the client's as-is inventory.

## Change log

- 2026-11-29: first version (291-report inventory, 18 templated reports).
