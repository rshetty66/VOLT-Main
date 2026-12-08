# Shared standards: evidence, design, build, verifier

## Evidence classes

Every claim belongs to exactly one class, shown as a badge or legend, and the class decides the confidence label.

| Class | Meaning | Visual |
|---|---|---|
| Public fact / verified | Audited filing, official release, regulator guidance | Green badge, High confidence |
| Client source | The client's own deck, diagram or discovery notes | Blue badge, High or Medium |
| Internal fact | Internal account information, internal pages only | Amber badge |
| Proposal or analysis | Our design, scoring or recommendation | Accent-colour tag |
| Hypothesis | Today-state statement not yet confirmed | "to test" wording, Medium |
| Estimate or illustrative | Modelled numbers, synthetic demo data, sample amounts | Red text or badge, Low |
| To verify (dagger) | Not re-confirmed; listed in the appendix | Dagger plus appendix entry |

Rules: name the exact disclosure ("adjusted net income attributable to shareholders", not "earnings"); preserve
attribution and dates for every public figure; keep a ranked source register; never mix a proposal into a fact table; show
every placeholder, unconfirmed duration and illustrative account number in red.

## Design system

**Layout.** One HTML file. Sticky header with a text logo or client short name, a page-name label and tab buttons numbered
01 to nn with the number in accent colour. Content width 1,250 to 1,420 px on a 12-column grid; cards with 1 px borders
and 10 to 13 px radius. h1 in Georgia serif at weight 400, 32 to 34 px; body in Segoe UI, Helvetica or Arial at 14 px;
code in Consolas. Archetype A adds header export controls: this tab or whole page, as Markdown or Word. Footer carries
only the page name, "Draft for discussion", the month and year, and "Demo data is synthetic and illustrative" where a demo
exists. Responsive below 900 px; print stylesheet hides controls.

**Theme tokens.**

```
Neutral dark
--bg #121212  --p1 #1c1c1c  --p2 #252525  --p3 #2f2f2f  --ln #3a3a3a
--tx #f2f2f2  --mu #a9a9a9  --dim #6f6f6f  --rd #E0301E  --gy #7D7D7D
--or [accent 1]  --tg [accent 2]  --yl [accent 3]  --tl #2C5F6E  --gn #6C9A62
.so { background:#1e1712; border-inline-start:4px solid var(--or) }

Client-branded light: dark navy tokens, then a light body override
--bg #00001c  --p1 #060a30  --p2 #0b1442  --p3 #122058  --ln #22316e
--tx #f2f5ff  --mu #aab4d8  --dim #7984ad  --yl #ffc861  --ok #7fbf6a  --bad #ff6b57
--or [client primary]  --tg [client secondary]
body { background:#fff; color:[client navy] }
.so { background:#EAF3FF; border-inline-start:4px solid [client primary]; color:[client navy]; border-radius:0 10px 10px 0 }

Black briefing shell
--bg #000  --s #101010  --s2 #171717  --line #323232  --txt #fff  --mut #aaa
--a1 [accent 1]  --a2 [accent 2]  --a3 [accent 3]  --p #e669a2  --g #59c98b  --r #ff7468
```

Keep recommendation references in a contrasting accent so they read as the advisor's view, not the client's.

**Charts.** Inline SVG only, drawn by small helper functions: bars, donut, line, waterfall. A chart title states the
insight, axes carry labels and units, bars compare, lines trend, waterfalls bridge, and one highlight colour marks the
data point that matters.

## Component library

Build only what the archetype needs, in plain JavaScript.

| Component | Behaviour |
|---|---|
| Tab router | Numbered tabs, hash deep links, keyboard accessible, stops running animations on tab change |
| Reference architecture | Boxes by layer; a view selector recolours and dims; links between boxes; click for role, produces, layer and tag; guided play with step counter, back and next |
| Lineage tracer | Click an attribute to animate hops from source to GL to consumer, listing each hop with its rule type |
| GL decision matrix | Toggle attributes into the GL and recompute code combinations, monthly lines and reconciliation surface from stated cardinalities |
| Lifecycle explorer | Product, stage and event pickers; trigger, debit and credit lines, model tables, analytical attributes, controls; a sample amount recalculates; manual and memo events flagged |
| Schema viewer | Entity cards, filters, DDL panel, copy buttons |
| Live demo engine | Seeded generator, book builder, pipeline runner, stage renderer with charts and tie-out badges, today and target modes, defect-rate slider |
| SQL console | Small lexer and parser over in-memory tables; aggregates, joins, HAVING, ORDER BY, LIMIT; sample queries |
| Wave plan | Gantt-style bars with milestones; click for scope and exit criteria; estimates in red |
| Confidence filter | Filters sections by High, Medium and Low |
| Export | Tab or whole page to Markdown and Word, text, tables and headings only |
| Toast and copy | Confirmation on copy and download |

## Technical build rules

- One `.html` file. No CDN, no external fonts, no images beyond inline SVG or data URIs. Opens offline.
- Escape every injected string through one `esc()` helper. No `eval`.
- Deterministic synthetic data from seeds, so the demo shows the same numbers every time.
- KPI values derivable from the page's data are computed at load, never typed.
- Example account numbers, codes and amounts are labelled illustrative.
- Size guide: archetype A 300 to 400 KB, B about 120 KB, C about 380 KB including the embedded pages.
- Test in a browser: every tab renders, every control works, no console errors, exports download.

## Verifier, before delivery

1. Every tab has a full-sentence action title, and the titles alone tell the story.
2. The first screen states the point of view, the trigger date and six KPIs.
3. Every published figure matches its cited source, with period, currency and basis (reported or adjusted).
4. Every claim carries its evidence class; estimates and placeholders are red; dagger items appear in the appendix.
5. Every so-what includes a trade-off.
6. No fact, name or figure from another client appears.
7. Recommendation and outcome tags are consistent across architecture, taxonomy and roadmap.
8. Computed KPIs are generated from the data, not typed.
9. The demo reconciles to the GL in target mode and shows breaks in today mode.
10. Internal-only content (fees, competitors, conflicts) appears only on internal pages, marked so.
11. The footer carries only page name, draft status and date.
12. It opens offline, with no console errors, exports work, and layout holds at 900 px.

## Lessons that recur

- Name the trigger and its date in the first headline; it frames every later tab.
- Tie wave 1 to the client's largest revenue line, quoting the published figure on the wave card.
- Walk the product lifecycle, not the transaction file: it surfaces the events handled today by manual files.
- Value is realised only at decommission; protect that wave in the plan.
- "A product is not an architecture": say what a vendor product covers and what it leaves to you.
- Present each executive office's concerns as your reading, never as quotes.
- Put corrections from prior drafts in the appendix; they build credibility.
- Note that the page was drafted with AI assistance and that figures were checked against the listed sources.

## Quick-start prompts

- **Archetype A**: build an Archetype A FIM point of view for [client], a [sub-sector] in [jurisdiction]. Trigger:
  [event and date]. Sources attached: [list]. Branding: client-branded light, primary [hex], navy [hex]. Wave 1:
  [product]; wave 2: [product]. Return the Spec first.
- **Archetype B**: build an Archetype B accounting hub on data fabric page for [client]. Current-state diagram attached
  ([date]). Target GL: [platform]; EPM: [platform]. Proof of concept: [source system and product]. Neutral dark theme.
  Return the Spec first.
- **Archetype C**: build an Archetype C briefing package for [client] on [topic]. Case pack attached. The client point of
  view is client-facing; the internal brief is internal only. Return the Spec first.
