---
name: finance-pov-pages
description: "Build an interactive, single-file HTML point-of-view page for a financial services client, to a fixed standard, in one pass. Three archetypes: a Financial Information Model point of view (eleven tabs) for a bank, wealth manager or insurer whose finance, treasury and risk numbers do not reconcile; an Accounting Hub on Data Fabric case (five tabs) for replacing custom-coded accounting logic; and a pursuit or executive briefing package (four tabs) holding a session page, a client-facing point of view, an internal brief and an architecture-and-evidence synthesis. Use when a client needs a CFO-ready POV page, a briefing or pursuit package, an accounting hub case, or the same client briefing rebuilt to standard, exported cleanly to Word and Markdown."
---

# Finance and data point-of-view pages

## When to Use

The request is for a client-ready point of view, briefing or pursuit package that an executive opens in a browser: a
Financial Information Model stance, an accounting hub case, or a session-plus-POV-plus-internal-brief pack. The output is
one self-contained HTML file with numbered tabs, no external dependencies, that exports to Word and Markdown.

For the accounting hub archetype (B), prefer the `accounting-hub-page` skill and its `build_accounting_hub` tool: it
already draws that page deterministically and runs the verifier. Use this skill for the surrounding standard, and for
archetypes A and C.

## How It Works

1. **Collect the inputs** below from the conversation, the scope answers and the files attached. Fill what is missing
   from the client's published figures and the attached documents. A missing input never blocks the build: insert a red
   placeholder such as `[$ TBD: annual run-cost saving]` or `[Confirm: target GL]` and list it under Open questions.
2. **Write the Spec and stop.** One paragraph: client, archetype, audience, model name, trigger, the point of view in one
   sentence, the tab list with draft action titles, sources, expected placeholders. Do not build until it is approved,
   unless the request says to proceed, in which case state the Spec and continue in one turn.
3. **Source pass.** Read every attached document. Take published figures from the latest annual report and the latest
   quarter only, and cite title, period, currency and basis (reported or adjusted). Verify public figures against
   official pages. Rank each source; when two disagree, the higher rank wins and the validation log records the other.
4. **Storyline before content.** Write every action title first and read them in sequence. They must carry the whole
   argument on their own: an executive reading only the titles should get the recommendation, the reason, the plan and
   the first decision.
5. **Content**, per `references/archetypes.md`. Every section closes with a so-what and its trade-off, and every tab
   ends with a source line naming what is proposal versus fact.
6. **Build** the single HTML file with the tokens and components in `references/standards.md`.
7. **Validate** against the verifier in `references/standards.md`, write the validation log, then deliver as
   `[Client]_[Topic]_[PoV | Accounting_Hub | Briefing_Package].html`. List open questions and every red placeholder in the
   reply.

### Inputs

```
ARCHETYPE            A (FIM point of view) | B (accounting hub) | C (pursuit or briefing package)
CLIENT               legal name, and the short name used in titles
INDUSTRY             retail bank | regional bank | wealth and asset manager | consumer lender | insurer
JURISDICTION         country, regulator(s), reporting currency, fiscal year end
AUDIENCE             CFO and Controller | CDO and CIO | internal pursuit team
ENGAGEMENT CONTEXT   the trigger, and its date: subledger end of life, GL go-live, RFP, new data leader
MODEL NAME           FIM, or the client's own term, used consistently
CURRENT TECH         GL, subledger, consolidation, EPM, data platform, ETL, BI
SOURCE SYSTEMS       each with what it holds
TARGET PLATFORMS     confirmed, or "to confirm"
REPORTING DOMAINS    default seven: statutory, regulatory, management, segment, product profitability,
                     customer profitability, FP&A
PRODUCTS WAVE 1, 2   wave 1 on the largest revenue line or most material product
PUBLISHED FIGURES    latest annual report and latest quarter
SOURCE DOCS          decks, diagrams, discovery notes, comment registers
BRANDING             neutral dark | client-branded light (primary hex, navy hex) | black briefing shell
KNOWN DATES          steering committees, due dates, regulatory deadlines
CONFIDENTIALITY      client-facing draft | internal only
DO NOT ASSUME         platform choice, named owners, fees, independence or conflict position
```

## The three archetypes

| Archetype | Tabs | Theme | Signature features |
|---|---|---|---|
| A. Financial Information Model point of view | 11 | Client-branded light | Trigger date in the headline; one data spine; the accounting engine posting a thin GL; ledger attribute cost calculator; recommendation tags on components |
| B. Accounting Hub on Data Fabric | 5 | Neutral dark | Current-state map with six views; ten-step target walkthrough; three-option comparison; product lifecycle explorer; parallel-run wave plan |
| C. Pursuit or briefing package | 4 | Black briefing shell | Evidence classes; competitor and conflict map; option scoring with NPV; executive-office views; timed session page |

Archetype A has a wealth variant: fees-on-assets framing, one definition per asset measure, holdings-to-fees spine,
intersegment eliminations, live fee demo. Sector adaptations are in `references/archetypes.md`.

## Content standards

- **Action title** on every tab: one complete sentence as the h1, in the pattern *what changes, the mechanism, the
  outcome the client gets*. An eyebrow line above it carries client, programme and tab theme; a three to five sentence
  lede below it gives the reasoning and the scope boundary.
- **Six KPI tiles** under each lede: big value, one-line explanation, mixing published client figures with design
  metrics. Values derivable from the page's own data are computed at load, never typed.
- **Evidence classes**: every claim is public fact, client source, internal fact, proposal or analysis, hypothesis, or
  estimate. Each carries its badge; estimates, unconfirmed durations and illustrative account numbers are red; unverified
  items take a dagger and appear in the appendix. The full table is in `references/standards.md`.
- **Recurring framing**: five outcomes depending on one model (define, trace, govern, consume, operate), five point-of-view
  statements each with a trade-off, a today-to-target paired table, and the thin-ledger-thick-model split.
- **Voice**: "Our analysis indicates", answer first, quantified, facts labelled apart from opinions, every recommendation
  with its trade-off. No filler, no unqualified superlatives, no stacked hedges. Never equate access with adoption, or an
  announcement with realised value.
- **Currency**: the client's reporting currency. Global platform figures stay in the currency reported, never silently
  converted.

## Pitfalls

- Building before the Spec is approved produces eleven tabs of the wrong argument.
- A missing trigger date flattens the whole page: the trigger and its date belong in the first headline.
- Tabbing the transaction file instead of the product lifecycle hides the events usually handled by manual files: fee
  amortisation, disputes, reversals, credit-loss true-ups, closures.
- Value is realised only at decommission; a roadmap without that wave has no benefit line.
- "A product is not an architecture": say plainly what a vendor product does and does not cover.
- Present each executive office's concerns as your reading, never as quotes.

## Change log

- 2026-12-08: added, from the finance and data point-of-view master prompt v1.0.
