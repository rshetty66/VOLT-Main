# Archetype detail

Tab content, interactions and sector variants for each archetype. Action titles are shown as patterns: write a real
sentence in each case.

## A. Financial Information Model point of view (11 tabs, client-branded light)

Trigger: the client's finance, treasury and risk numbers do not reconcile, or a new GL, subledger or data leader forces
the question. Bank variant is the default; the wealth variant is below.

| # | Action-title pattern | Required content | Interactions |
|---|---|---|---|
| 01 | "One integrated [model] lets [Client] [trigger outcome] on trusted data before [date]" | Lede; six KPIs (trigger date, manual effort removed, reconciliation effort, domains and common elements, scale figures from filings, computed entity and attribute counts); five statements with trade-offs; today-to-target table; five outcomes; report-led method in five steps; schema fit-gap computed from tab 06; thin-ledger and thick-model split; design principles | Click an outcome to highlight related components; computed fit-gap chart |
| 02 | "Seven reporting domains, one model: so every view adds up to [statutory figure]" | Six KPIs from filings; reporting-domain cards; common data elements matrix (element by domain, owner Finance, Treasury, Risk or Shared); profitability chain showing what each function contributes; the client's published segment results or income statement with the model elements behind each line | Filter the matrix by domain; filter by owner |
| 03 | "[n] L1 domains and [n] L2 processes show where the model is consumed, which recommendation changes each process, and where GenAI helps most" | L1 cards; L2 table with current systems, recommendation or outcome tags, model elements, GenAI potential (high or moderate); L3 and L4 drill-down | Click an L1 to filter; click a row for L3 and L4 |
| 04 | "All source feeds converge on [spine], so [engines] and every reporting domain consume a single reconciled result" | Reference sequence: sources, provisioning area, operational engines, analytical engines, common results area, analysis and reporting, consumers; cross-cutting bands for data governance, integration, master data, end-to-end management and SLAs; GL attribute decision matrix | Views: full, all links, accounting flow, risk and treasury flow, lineage today, lineage target, wave 1, wave 2; eight-step guided play; click a box for detail; the GL matrix toggles recompute code combinations, monthly GL lines and reconciliation pairs from stated assumptions |
| 05 | "Every attribute is mapped once from [sources] into the model, posted by [engine] to the GL, and traceable end to end" | Horizontal data architecture: top ten attributes per system, through ingestion and quality, model, engine, GL and consumption; six-step mapping approach with a quality gate each; transformation rule types; build-ready mapping specification; one contract or holding traced value by value | Click an attribute to trace lineage hops; play lineage examples; filter the spec |
| 06 | "The [model] schema carries every element the reporting domains need" | Logical diagram with the contract (or holding) at the centre; entity cards with attributes, keys, critical-data-element flags and adopt, extend or defer tags; DDL | Highlight by wave, extensions, CDEs; click an entity; copy the DDL; copy the full schema |
| 07 | "The Master Accounting Flow takes each product from [start] to [end], so every posting rule is defined once on model data" | Six KPIs (products, stages, events, posting lines, memo events, controls); prior-delivery reference, anonymised; lifecycle explorer with stage, event, trigger, debit and credit, model tables, analytical attributes and controls; events handled today by manual journals flagged; eight controls | Product, stage and event pickers; a sample amount recalculates the postings; highlight controls per event |
| 08 | "Pick a report and watch it pull only the data it needs, calculate once, and reconcile to the GL by design" | Seeded synthetic client-shaped book (three seeds); eight-stage pipeline: report needs, source extracts, map once, quality at ingestion, rules run once and thin journal, enrichment (FTP, ECL, capital, eliminations, cost allocation), reconcile by design, drill from GL to contract and source; today versus target toggle; defect-rate slider | Run pipeline and Reset; per-stage charts and tie-out badges; in-browser SQL console (SELECT, JOIN, LEFT JOIN, WHERE, GROUP BY, HAVING, ORDER BY, LIMIT) with sample queries |
| 09 | "Assess, enable, optimize: six steps take [Client] from report inventory to a loaded, reconciled model, with AI accelerators at each step" | Six steps with client-specific activities; accelerators mapped to the steps they speed up | Play through steps; click an accelerator to highlight its steps |
| 10 | "Prove the model on [product] in twelve weeks, [next scope] by week 24, then [later scope]" | Indicative 24-week wave plan with milestones; value cards tying each wave to a published figure; data sourcing roadmap in four-month periods; proposed RACI by data domain; ordered client decisions; risks and mitigations; accelerators; next 30 days | Click a wave for scope and exit criteria |
| 11 | "Every section traces to a named source, carries a confidence level, and has been checked against [filings or deliverables]" | Ranked source register; confidence by section; dated validation log; open questions; capabilities used to build the page; download panel | Filter by confidence; whole page or a single tab as Word or Markdown; sources and validation as Word |

### Sector adaptations

- **Bank**: contract-centred model; normalised data spine; accounting engine; FTP, ECL and capital; segment net interest
  income after FTP; recommendation IDs tagged on components and processes.
- **Wealth and asset manager**: holding-centred model; fee schedules, fee events, trailers, dealer compensation; every
  asset measure defined once; intersegment eliminations; lending and securitisation in a later wave.
- **Insurer**: policy and contract-group centred; IFRS 17 measurement; actuarial engines treated as analytical engines.

## B. Accounting hub on data fabric (5 tabs, neutral dark)

Use when accounting rules are custom-coded across processors, ETL and a warehouse, and a new GL or EPM is coming. Build
this one with the `accounting-hub-page` skill and the `build_accounting_hub` tool rather than by hand: it draws the page
and runs its own verifier. The tab set, for reference:

01 Today: the custom-coded engine spread across platforms and data paths, mapped to reference-architecture columns, with
views for the accounting path, the secondary data path, where custom logic lives, manual touchpoints and gaps.
02 Target accounting hub: one rules engine, one golden source, thin GL plus EPM, every GL line traceable, zero manual
files, daily automated reconciliation; medallion layers; a three-option comparison (keep custom code, engine inside the
GL, data fabric hub) across where rules live, ingestion, GL load, close and consolidation, golden source, change and
audit; a ten-step guided walkthrough.
03 Financial Information Model: core entities around the contract; three chart-of-accounts layers (thin GL, thick
subledger, analytical); golden thread; define once, contract grain, event-driven, two dates.
04 Master Accounting Flow: six steps from source and data contract to GL posting and close; lifecycle explorer; eight
controls; manual and memo-event legends.
05 Migration and parallel run: source-by-source waves, four parallel-run stages (shadow, parallel, cutover,
decommission), zero unexplained variance before cutover, disposition per legacy component, saving shown in red until
proven.

## C. Pursuit or executive briefing package (4 tabs, black briefing shell)

A black shell hosts three self-contained pages as embedded iframes (base64 data URIs) plus one native synthesis tab.

**Tab 1, session page.** Optional session timer (start, reset) and a print one-pager, in two views.
- *Client one-pager*: hero with six KPIs and year-on-year deltas; footprint map; peer position (market cap and total
  assets ranked, with a so-what); financial performance for three fiscal years, reported and adjusted, with a chart and
  segment earnings marked "Directional"; key executives with a change timeline, initials instead of photos; products and
  services by segment; top five stories with dates and sources.
- *Case study*: situation; scenario (envelope, duration, markets, weeks to signature, competitors); five friction cards,
  each with a probe; the bind (choose your downside); facilitator prompts; decision cards with wins and costs; short read
  timer.

**Tab 2, client point of view (client-facing).** Ten sections plus an appendix: summary, answer first, four KPIs, four
conclusions, recommendation with NPV and trade-off; how peers compete; the client today (results plus a public estate
table of layer, what was done, date, implication); platform landscape; concept clarification where a vendor product is
confused with an architecture; regulatory lens (instrument, status, implication); options scored 0 to 5 with a target
reference architecture; investment case (five-year NPV, stated discount rate, phasing and ramp, labelled estimates);
executive-office views (concern, lead with, KPI, stated as our reading); recommendation and roadmap with do and do-not
plus trade-offs over three horizons (0 to 6, 6 to 18, 18 to 36 months). Appendix: basis of figures, dagger items,
corrections from a prior draft, risks and assumptions, AI-assistance note, dated sources.

**Tab 3, internal briefing (internal only).** The answer; conflict and independence map; competitive field;
counter-positioning (expected pitch, what they cannot easily say, our counter); three win themes; pursuit risks with
fixes; next 60 days with action, owner and date; appendix of items to verify and sources. Banner: internal, not for
client distribution.

**Tab 4, architecture and evidence (native).** A synthesis headline; why now (public facts) and why us (internal facts)
cards; a layered target architecture (experience and agents, AI and model services, neutral control plane, data products
and storage, sources) with flow labels between layers; a verified evidence register with classification and relevance;
three messages and immediate moves.
