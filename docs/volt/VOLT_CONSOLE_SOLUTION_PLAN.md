# VOLT Console — Solution Plan

**Status: for expert review. No further build until this is read.**
Prepared 2026-12-09. Live deployment `94e83e3`; one outstanding branch (`feat/finance-table-first`) holds
work that is complete and tested but **not merged or deployed** (see §7.3).

This document is deliberately blunt about what is real, what is synthetic, and what is not built. A
finance architecture is only worth reviewing if it does not overstate itself.

---

## 0. How to read this

| § | What it covers | Read if you are |
|---|---|---|
| 1–2 | What the product is, how it runs | Architect, platform, security |
| 3 | Data platform: every table, count and lineage source | Data architect, Databricks owner |
| 4 | Domain model: record-to-report, FIM, close, reconciliation, breaks | Finance SME, controller |
| 5 | The honesty invariants the code enforces | Auditor, model risk |
| 6 | **UX design**: language, IA, every screen, drawer, drill model | Designer, product, end user |
| 7 | What is live today, verified | Anyone wanting proof |
| 8–10 | Gaps, roadmap, questions for review | All |

---

## 1. What the product is

VOLT Console is a finance-transformation console for a G-SIB treasury/controller function. It does not
hold data of its own: it **reads a Unity Catalog model built from the bank's own master workbook** and
shows, for one product at a time, the whole path from a source system to the books that consume it —
with the evidence for every figure one click away.

Three claims the design makes, and is built to keep:

1. **Every number is traceable to a table, a statement or a rule.** Nothing is typed into the UI.
2. **"Not read" and "zero" are different statements.** A failed or absent read says so; it never
   renders as a zero.
3. **Synthetic data is labelled as synthetic, everywhere it appears.**

Scope of the data today: 26 products (14 posting, 12 designed but not booked), 394 business events,
8,326 event instances, 15,476 journal lines, 152 FIM lines, 84 posting rules, 49 IFRS/US-GAAP
differences, 63 close tasks, and a new 96-row reconciliation-break inventory.

---

## 2. Runtime architecture

```mermaid
flowchart LR
  subgraph Browser["Browser (React 19 + Vite)"]
    UI["Product screen<br/>12 tabs + evidence drawer"]
  end
  subgraph Render["Render (Docker, single service)"]
    API["Express API<br/>59 routes + 14 routers"]
    KN["Committed knowledge<br/>JSON: registry, taxonomy,<br/>roles, agent register"]
    AUD["Audit chain<br/>hash-linked JSONL"]
  end
  subgraph DBX["Databricks (Unity Catalog)"]
    WH["Serverless SQL warehouse<br/>ca6aaf8c361c1ea6"]
    REG["registry (55 tables)"]
    R2R["registry_r2r (14)"]
    CLS["registry_close (11)"]
    OTH["registry_fx / gaap / p2p (19)"]
    LIN["system.access.column_lineage"]
  end
  LLM["Foundation model<br/>(Ask / agents)"]

  UI -->|"fetch /api/*"| API
  API --> KN
  API --> AUD
  API -->|"SQL Statements API, read-only"| WH
  WH --> REG
  WH --> R2R
  WH --> CLS
  WH --> OTH
  WH --> LIN
  API -->|"tool calls, budgeted"| LLM
```

**Components**

| Layer | Technology | Notes |
|---|---|---|
| Web | React 19, Vite, TypeScript, custom CSS (no UI kit) | One screen per tab, no long scrolls |
| API | Node 22, Express, TypeScript run via `tsx` | Read-only SQL seam; no ORM |
| Data | Databricks Unity Catalog + serverless SQL warehouse | SELECT/WITH/SHOW/DESCRIBE only, enforced server-side |
| Evidence | Committed JSON knowledge + warehouse reads | Each figure tags itself `live` or `snapshot` |
| Governance | Hash-chained audit log; model-risk register; roles.json | Four-eyes on approvals; agents may not approve |
| Deploy | Docker image on Render; blueprint in `render.yaml` | `dockerContext: .` — the image must carry `agents/`, `plugins/volt`, `docs/*` |

**Authentication**: password mode (`VOLT_AUTH_MODE=password`), session cookie signed with
`VOLT_SESSION_SECRET`, bootstrap users from `VOLT_BOOTSTRAP_USERS`. Demo accounts are
`user1 / demo1-volt-2x26` and `user2 / demo2-volt-2x26`; the acting identity rides on `x-volt-actor`
for role-scoped actions. Roles: `analyst`, `controller`, `group-controller`, `cfo`, `auditor`, plus
three agent identities that may propose and comment but **never** approve, resolve, post or escalate.

**Known platform gaps** (see §8): no tenant isolation or row-level security beyond line-of-business
scoping; no per-query cost metering; long-running agent runs are budgeted, not queued.

---

## 3. Data architecture

### 3.1 What exists in the warehouse (read live today)

Catalog `workspace`, six schemas, 99 tables. Row counts read on 2026-12-09:

| Table | Rows | Role |
|---|---:|---|
| `registry.evt_event_catalogue` | 394 | The business/accounting event catalogue, with FIM line, archetype, Dr/Cr and the 9-dimension COA strings |
| `registry.fact_event` | 8,326 | Event instances actually written by the engine |
| `registry.fact_journal_line` | 15,476 | Journal lines per instance: account, Dr/Cr, amount, dimensions |
| `registry.fact_instrument` | 2,160 | Instruments per product (the book) |
| `registry.fpr_finance_taxonomy` | 152 | The finance information model, L1→L6, with consumer flags |
| `registry.arc_posting_rule` | 84 | Posting rules: archetype → Dr/Cr accounts |
| `registry.arc_gaap_diff` | 49 | IFRS vs US GAAP differences with severity |
| `registry.prd_coverage` | 26 | The book's own count per product (instruments, journals, accounts) |
| `registry.coa_account` | 204 | Chart of accounts with 9-dimension profile |
| `registry_r2r.journal_entry` | 8,731 | Posted entries (subledger → GL) |
| `registry_r2r.journal_entry_line` | 16,317 | Entry lines with the nine reporting dimensions |
| `registry_r2r.trial_balance` | 262 | Trial balance |
| `registry_close.fact_close_task` | 63 | Close tasks placed on BD0–BD7 |
| `registry_close.fact_recon_break` | **96** | **New: reconciliation breaks (synthetic, seeded — §4.6)** |
| `system.access.column_lineage` | 11,925 | Column-level edges touching `workspace.registry%`; latest 2026-12-08T23:56Z |

Schemas: `registry` (55), `registry_close` (11), `registry_r2r` (14), `registry_fx` (8),
`registry_p2p` (7), `registry_gaap` (4). Plus `osfi_banks` for return lines.

**One material fact for the review**: the book holds **one posting quarter** — `fact_event.posting_date`
runs 2026-01-01 → 2026-03-28 across 84 dates. Any "eight-quarter trend" therefore contains **one real
quarter and seven derived ones**, and the console labels which is which (§4.6).

### 3.2 The build pipeline (reproducibility)

`databricks/00…21` notebooks rebuild the model from the master workbook: upload CSVs → ingest → validate
(row counts vs manifest, FK anti-joins) → facts → r2r → OSFI bridge → FX → close → GAAP → P2P → product
coverage → product events → `16_build_recon_breaks.py` (new) → publish. `20_run_pipeline.py` chains them;
`21_run_notebook.py` runs one. Every notebook takes `CATALOG`/`SCHEMA` widgets and raises on a failed
check rather than publishing a half model.

### 3.3 Provenance

Every API payload carries where its figures came from. Per-figure: `byFigure: { figure: "live" | "snapshot" }`.
A failed read produces `liveError` and `missing[]`, and the figure's tile is tagged accordingly. The
committed snapshot builder still exists but is **not used on the live path** — the owner asked for live
reads only, and the snapshot path is reserved for a future daily snapshot that will itself read Databricks.

---

## 4. Domain model

### 4.1 Record to Report — five layers, in flow order

The screen shows these on **one row, left to right**, never stacked:

```
01 Source systems → 02 Landing & contracts → 03 Accounting engine → 04 Ledger & measurement → 05 Consumption
```

*Source systems and landing are inputs; the accounting engine is step 1 of the R2R process itself.*

Per layer, what the model can prove:

| Layer | Proves | Warehouse source |
|---|---|---|
| 01 Source | system of record per event; no interface/feed table exists | `evt_event_catalogue.primary_system` |
| 02 Landing | contract type, process area (L1/L2), FIM line, archetype | catalogue row |
| 03 Engine | rule (archetype), Dr/Cr template, instance written | `arc_posting_rule`, `fact_event` |
| 04 Ledger | BS class, accounts, 9-dimension COA strings, trial balance | `coa_account`, `fact_journal_line`, `registry_r2r.*` |
| 05 Consumption | which of 8 consumers read the line (GL, Consol, Stat, Mgt, Reg, FP&A, Analytics, Ops) | FIM consumer flags |

### 4.2 The eight-hop lineage

For any event, the console walks:

```
source → catalogue (contract) → instance (engine) → journal → book → ledger → FIM → report
```

Each hop is one of two things and is drawn differently:

* **declared** — a registry key (`fpr_id`, `arc_id`, `journal_entry_id`). True by definition; proves nothing was written.
* **recorded** — a column edge in `system.access.column_lineage` for that table pair. Evidence.

Today, for a verified event: 2 of 8 hops are `recorded`, 6 are `declared`. The Lineage tab states that
sentence explicitly rather than letting a diagram imply eight writes.

### 4.3 FIM and rule coverage

152 FIM lines (L1→L6), 84 posting rules. Coverage is measured against FIM lines: **77 of 152 carry a rule**
portfolio-wide; a product typically uses 22–23. Uncovered lines are shown, not hidden — that is the gap an
auditor asks about.

### 4.4 Close calendar

63 close tasks on BD0–BD7. The placement rule is stated in code (`closeStage`) and applied to the
inventory's own `category`:

| Category | Day | Why |
|---|---|---|
| Interface / data completeness | BD1 | must clear before anything downstream ties |
| Transaction matching / position | BD1 | closes with the subledger |
| Subledger to GL / balance substantiation | BD2 | tie out once the subledger closes |
| Recalculation / master data | BD2 | must hold before the books close |
| Roll-forward / intercompany / tax | BD3 | settle before consolidation |
| Regulatory / report / disclosure | BD6 | tie out after consolidation |
| anything else | BD4 | hard close |

Frequencies of "daily / weekly / per payment run / event-driven" go to BD0 as continuous controls.
The calendar is marked **proposed**, not the bank's own.

### 4.5 Reconciliation inventory

From the bank's workbook (`GSIB_Master RECVARIANCE_INVENTORY_Taxonomy.xlsx`): **321 reconciliations**,
135 variance analyses, 44 attestations, 116 processes, 23 sources, 12 towers, 11 categories, 9 patterns.

Each row carries: what is compared (side A, side B), the **grain key**, the agent pattern, the tolerance
approach, frequency, first-line owner, reviewer/approver, the attestation it supports, driver and priority.
**Every row is drillable** and shows the arithmetic of its pattern (§6.6).

Pattern formulas (one statement per pattern, no operand values supplied by code):

| Pattern | Formula | Reconciled when |
|---|---|---|
| MAP | `unmapped = |A| − |A ∩ B|` | nil unmapped/orphan |
| TXN | `matched = |A ∩ B| on key; unmatched = (|A| − matched) + (|B| − matched)` | no unmatched, or within tolerance |
| BAL | `difference = ΣA − ΣB` | within tolerance (zero by default) |
| TIE | `difference = ΣA − ΣB`, A reported vs B derived | within tolerance |
| ZERO | `residual = ΣA` | residual = 0 |
| RCALC | `difference = recomputed − recorded, line by line` | max |difference| = 0 |
| RF | `difference = closing − (opening + additions − reductions ± revaluation)` | difference = 0 |
| CTL | `exceptions = rows failing the predicate` | exceptions = 0 |
| POS | `difference = Σ quantity A − Σ quantity B` | within tolerance |

### 4.6 Break inventory (new, synthetic, labelled)

The console's three break views had no table to read. On 2026-12-09 I created
`workspace.registry_close.fact_recon_break` (96 rows) and the pipeline notebook that reproduces it.

**What is real and what is drawn** — this is the part an expert should scrutinise:

| Element | Real or drawn |
|---|---|
| Dimension set (L1 process) | **Real** — the six processes that have posted journal lines |
| Value compared, quarter 2026-Q1 | **Real** — the book's own journal value per process, from `fact_journal_line` |
| Value compared, other seven quarters | **Derived** — the real value × a seeded volume factor (0.78–1.17) |
| Break rate | **Drawn** from a seeded base per pattern (TXN 2.1 bp … ZERO 0.2 bp), with a slow decline and ±40% jitter |
| Status, ageing, owner, root cause | **Drawn**, seeded, so that the recent quarter is mostly open |
| Close day | **Not stored** — derived from `category` by the console's own rule |

Every row carries `basis = 'SYNTHETIC'`, `generator`, `seed = 20261208` and `anchor_basis ∈ {BOOK, DERIVED}`;
12 rows are BOOK, 84 are DERIVED. The console prints the label and the split beside every figure. The
generator refuses to publish rows where `break_value > compared_value` or `break_value < 0`.

Result today: 96 breaks over 8 quarters (2024-Q2 → 2026-Q1), **17 open**, CAD 7,993 open value,
open break rate 1.40 bp, cleared 0.99 bp.

### 4.7 Agent catalogue and model risk

Three agents (`agent:recon`, `agent:variance`, `agent:journal-entry`) with declared tools, an authority
list (`may` / `may not`), risk rating, evaluations and approval state. All three are **not approved** — no
person has signed them, and the register says so. The register self-audits against the agent files it
hashes (sha256); an agent whose file changed after approval loses its signature rather than ageing into a
false assurance. Until 2026-12-09 the *image* did not carry `agents/`, so the audit reported all three
files missing; that is fixed, and the build now fails if the register names a file the image lacks.

---

## 5. The honesty invariants

These are enforced in code and pinned by tests. They are the reason to trust a screen.

1. **A failed read is never a zero.** It becomes a sentence naming what could not be read, and the tile
   is tagged. (`liveError`, `missing[]`, `byFigure`)
2. **No chart with no rows.** A frame that would read as zero is replaced by a stated absence.
3. **Synthetic is labelled at the point of use**, not in a footnote (§4.6).
4. **Declared ≠ recorded.** A registry key is drawn as a key; only a `column_lineage` edge counts as
   evidence.
5. **A difference is subtracted, never asserted.** The old tie-out printed `difference: 0` from a ternary;
   it now computes `A − B` from two named sides and prints "not computed" when a side was unread.
   (Live: journals 1,443 vs 1,444 → −1; FIM lines 23 vs 22 → +1. Both were previously hidden.)
6. **No invented identifier.** `catalog.schema.table` is assembled only when every part is present; the
   literal `undefined` is refused. (A live `NO_SUCH_CATALOG_EXCEPTION: Catalog 'undefined'` came from
   reading statement rows by index instead of by column.)
7. **Approval is a named act.** A repository cannot sign its own model; an approval records who, when,
   note and evidence, and dies when the file hash changes.
8. **Rules state themselves.** Every derived placement or formula shows its rule and its reason, so a
   reader can argue with it.

---

## 6. UX design

### 6.1 Design language

| Token | Value | Use |
|---|---|---|
| Ground | near-black `#0B0906` → panels `#12100C` | everything sits on black |
| Kesar (saffron) | `#FF9E2C` | primary accent, active tab, focus |
| Swarna (gold) | `#E8B94A` | recorded evidence, keys, ids, formulas |
| Sindoor (vermilion) | `#E0452B` | failures, gaps, open breaks |
| Status green/amber/red | reserved strictly for pass / at-risk / fail | never decorative |
| Neutrals | warm greys for structure and secondary text | tables, rules, notes |
| Type | one sans stack for prose; one mono for ids, keys, statements, figures | base 14px UI, 8.5–12px for data labels |
| Spacing | 8-point scale | card padding 10/16, gaps 8/12/24 |
| Radii | 6px cards, 3px chips | 2D boxes, no skeuomorphism |
| Motion | flows animate along their arrows; `prefers-reduced-motion` disables it | never motion as the only signal |

Numbers are always formatted symmetrically: product against portfolio as one string — **"28 of 201"**,
never two loose numbers a component could pair wrongly.

### 6.2 App shell

Left rail, collapsible, one section per job:

```
Product · Console · Workflows · Studio · Reference · Services · Templates
Datasets · Analytics · Quant · Memory · Chats · Knowledge · Ledger · Usage · Platform
```

Top bar: product selector (application, always default PRD-05), role chip, Global/Product toggle, theme,
and the acting identity. No nine-link row of tabs.

### 6.3 Product screen information architecture

Twelve tabs, ordered by the flow of work, plus `Platform` at the bottom of the rail:

```
Overview · Business events · Accounting events · Architecture flows · Orchestration · FIM
Lineage · Process flows · Drilldown · Datasets · Dashboards · Governance
```

The three agents, the eight business use cases and the six platform layers are demoted to **Platform**.
Changing the product resets filters and updates every tab; if a lane would be empty, it says why and
offers a clear-filter action.

### 6.4 Screen by screen

**(a) Overview** — the whole story on one screen.

```
┌ APPLICATION  PRD-05 · Residential Mortgage · 28 events · Posted ──────────────────────────┐
│ [Posted] [This application ●] [All products]                        28 of 201 events     │
├──────────────────────────────────────────────────────────────────────────────────────────┤
│ 01 SOURCE     02 LANDING      03 ENGINE        04 LEDGER        05 CONSUMPTION            │
│ ┌────────┐ → ┌────────────┐ → ┌────────────┐ → ┌────────────┐ → ┌───────────────┐         │
│ │Temenos │   │FPR-A016    │   │REPO · 84   │   │BS-L · 22 ac│   │GL Consol Stat │         │
│ │ 20 ev  │   │Off-balance │   │Dr 710100   │   │9-dim COA   │   │Reg FP&A Ops   │         │
│ └────────┘   └────────────┘   └────────────┘   └────────────┘   └───────────────┘         │
├──────────────────────────────────────────────────────────────────────────────────────────┤
│ Instruments 200 · Journals 1,443 of 7,738 · Accounts 20 · FIM 23 of 152 · Gates 25/25     │
│ Evidence: Verified 23 · Defined 4 · Gap 1        Standards: IFRS 9 / ASC 860 (internal)   │
└──────────────────────────────────────────────────────────────────────────────────────────┘
```

Click any plate chip → that chip's events highlight across all five layers. Click the plate → a drill of
its plan area. Every KPI carries a `live` tag; a figure read from nothing says so.

**(b) Business events / Accounting events** — tables, not charts: event id, transaction event, accounting
event, stage, rule, Dr/Cr accounts, FIM line, evidence badge. Row click → evidence drawer. Ten rows, then
"show more".

**(c) Architecture flows** — the same five plates at full size, each a 2D box that opens its plan area; the
process bands beneath show where the product sits in the bank's process taxonomy.

**(d) Orchestration** — a horizontal swimlane of the 10 lifecycle stages, arrows between hand-offs, actor per
step (system / agent / human) and event count. Stage click → the events in it.

**(e) FIM** — coverage per L1 process as rows: lines total, covered, uncovered, and the events that resolve
there. Covered/uncovered is a number pair, not a stacked bar (§6.8).

**(f) Lineage** — the eight hops, left to right, each a box with its table, its key, its value and a proof
badge (`recorded` / `declared key`). Under it: the chain in sentences, generated from the same fields, so
text cannot drift from the drawing. A hop with no journal says *"one event, not a broken product: 27 of
PRD-05's 28 catalogued events carry journal lines"* and offers the example event to trace.

**(g) Process flows** — the close calendar as a single BD0…BD7 timeline (not eight date pickers) with recon
and variance counts per day, and the work queue as cards grouped by state.

**(h) Drilldown** — every row behind a figure, ten at a time, each with its source table and statement.

**(i) Datasets** — what the screen is reading: catalogs → schemas → tables → twenty rows, with the statement
and duration shown. Defaults to the catalog that holds the finance schemas.

**(j) Dashboards** — the break inventory (§6.5) plus control gates as rows per group.

**(k) Governance** — model risk register (heatmap replaced by a table of agents × rating × state), the
register's self-audit, approvals with who/when/hash, and the audit trail with chain state.

**(l) Platform** — the agents, the use cases, the six DFRA layers and what each does and does not yet do.

### 6.5 The break inventory panel (as built)

```
┌ Break inventory ─────────────────────────────────────────────────────────────────────────┐
│ [synthetic] Every row is SYNTHETIC… 12 of 96 rows rest on the book's own quarter        │
│ Open 17 · Open value $7,993 · Compared $… · Rate 1.40 bp · Recorded 96                   │
├─────────────────────────────────────────────────────────────────────────────────────────┤
│ Open breaks by close day          │ Open breaks by age                                    │
│ BD1 Interfaces & completeness  4  │ 0-5 d    7   $2,602                                   │
│ BD2 Subledger to GL            6  │ 6-30 d   4   $1,202     each row → "Open"             │
│ BD3 Roll-forward               2  │ 31-90 d  3   $1,100                                   │
│ BD6 Reporting                  5  │ >90 d    3   $3,089                                   │
├─────────────────────────────────────────────────────────────────────────────────────────┤
│ Break rate by process, last 8 quarters                                                  │
│ Process              Compared   Rate    Open  25Q4 26Q1 …            (bp per quarter)    │
│ Record to Report     $…         1.4 bp  7     …    1.4    [Open]                         │
├─────────────────────────────────────────────────────────────────────────────────────────┤
│ ▸ drill: 10 of 40 rows, largest first                                                   │
│ BRK-2026Q1-00001  2026-Q1  Recalculation  OPEN  302 d  $1,000  $0.14  1.4 bp  Timing…    │
└─────────────────────────────────────────────────────────────────────────────────────────┘
```

When the table is absent the panel names the table and the command that builds it — **it never draws zeros**.

### 6.6 Selection and drill model

* **Product drives everything.** Every figure is product-of-portfolio; changing the product updates strip,
  tables, lineage and dashboards, and resets filters.
* **Three-level drill with a breadcrumb**: `PRD-05 › Lineage › EVT-0102 › Journal`. Back restores the
  previous level *and* the scroll position.
* **Selection has meaning**: a layer filters the flow to the events carrying it ("Murex · 20" highlights
  those 20 and shows coverage); a stage shows its events, archetypes and control status; an event
  highlights its full path and opens the drawer.
* **Ten rows, then "show more".** Tables live inside drills and drawers, never as a 28-row wall on a tab.
* **Filters always offer a clear action** and an explanation when a lane is empty.

### 6.7 Status vocabulary (one vocabulary, defined in tooltips)

| Badge | Means |
|---|---|
| **Posted** | instruments exist and journals are booked |
| **Sample** | journal lines exist; coverage status is Sample |
| **Design only** | the registry designs the events; nothing is booked |
| **Verified** | rule exists, product posts, no gate fails |
| **Defined** | rule exists, nothing has posted yet |
| **Gap** | no rule or no control |
| **recorded / declared key** | column edge exists / registry key only |
| **synthetic** | drawn from a seed, not a bank record |

### 6.8 Charts: decision and replacement

The owner's instruction is **"strip every chart"**. The plan is therefore: no charts on the Product screen.
Each chart's content becomes rows you can open.

| Was a chart | Becomes |
|---|---|
| Events per lifecycle stage (bar) | stage table with counts + drill to events |
| Archetype → class → consumer (Sankey) | path table: rule, class, consumer, events |
| FIM coverage (stacked bar) | per-L1 rows: total, covered, uncovered |
| Journals by account (treemap) | account table with line and journal counts |
| Open breaks by ageing / close day (bars) | break inventory tables (§6.5) |
| Break rate by tower (line, 8 quarters) | rate-by-process table with one column per quarter |
| Compared vs rate (bubble) | compared / rate / open columns on the same table |
| Control gates (progress bar) | gate table per group, pass/fail with counts |
| Close calendar / queue (bars) | calendar rows and queue cards |

Status: three of these are done (break inventory, gates rows pending, dashboards partially). The rest are
roadmap P1 (§9). Chart.js code stays in the tree until each is replaced, so no tab is left blank mid-migration.

### 6.9 Empty and error states (catalogue)

| Situation | What the user sees |
|---|---|
| Warehouse unreachable | "the warehouse read failed: <reason>"; every tile tagged `not read` |
| Table absent | names the table and the notebook/command that builds it |
| Nothing posted for a product | "Design only" plus what the registry would post |
| Event with no journal | "this event is defined and not posted", with the product's posting count for contrast |
| Filter yields nothing | "no row carries that filter" + clear action |
| Snapshot vs live | per-figure tag, never a global claim |

### 6.10 Accessibility and interaction details

Keyboard: every hop, chip and table row is focusable; drawer traps focus and closes on `Escape`.
ARIA: `role="tablist"`/`tab` on tab bars, `role="list"` on lineage, `aria-label` on charts and tables.
Contrast: gold on black ≥ 7:1; saffron reserved for accents so it never carries meaning alone.
Motion: flow animation respects `prefers-reduced-motion`; nothing is conveyed by animation only.
Density: 8.5–12px for data, 14px prose, numbers tabular so columns align.

### 6.11 Planned: lineage-model drilldown

Replace the Lineage tab's chart with an eight-hop drill: clicking a hop opens that hop's rows from the
warehouse — journal lines for an event, book lines for the accounts touched, COA rows, FIM node, consumers
— each table stating the key it joined on and whether that key is declared or recorded.

```
[source]→[catalogue]→[instance]→[journal]→[book]→[ledger]→[FIM]→[report]
                                    ▲ selected
┌ journal · fact_journal_line · joined on event_id (declared) · 10 of 10 rows ─────────────┐
│ journal_id                     line  account  name          Dr/Cr   amount   rule v      │
│ J-PRD-05-00051-EVT-0102-01     1     710100   Loan …        DR      453,200  84         │
│ J-PRD-05-00051-EVT-0102-01     2     210100   Deposit …     CR      453,200  84         │
└──────────────────────────────────────────────────────────────────────────────────────────┘
```

Acceptance: each hop either returns rows or says why not; the drill never changes the hop's proof badge;
breadcrumb reads `PRD-05 › Lineage › EVT-0102 › journal › 2 of 10 rows`.

### 6.12 Planned: double locks on reconciliation

Today a reconciliation is a row. The design adds **two independent locks**, because one signature on a
tie-out is a claim and two are a control:

```
┌ REC-R2R-001 · GL chart of accounts to consolidation and EPM mapping   MAP   P1 ──────────┐
│ Compares   ERP chart of accounts (active)  against  Consolidation & EPM hierarchy        │
│ Grain key  Natural account        Formula  unmapped = |A| − |A ∩ B|                      │
│ Reconciled when  nil unmapped.  Tolerance: zero unmapped or orphan members               │
│                                                                                          │
│ LOCK 1  prepared   ● closed  analyst.demo   2026-12-09 14:02  hash 9f2c…                │
│ LOCK 2  approved   ○ open    needs a different person with approve authority             │
│ [ Lock as prepared ]  [ Lock as approved ]   state: 1 of 2 locks — not reconciled        │
└──────────────────────────────────────────────────────────────────────────────────────────┘
```

Rules to enforce server-side, each with its own refusal message:

1. A lock is signed by a **person**; an agent identity may prepare but never approve.
2. **Lock 2 needs lock 1** — nothing to approve while the preparer's lock is open.
3. **Four eyes** — the approver must not be the preparer; refusal: "the same person cannot close both locks".
4. Locks are recorded against a **hash of the row's evidence** (sides, key, tolerance, category, priority).
   Change the workbook row and both locks stop counting, and the row says "held against an earlier version".
5. A prepared lock cannot be released while an approved lock stands.
6. Every lock, release and refusal appends to the hash-chained audit trail with actor, role and hash.
7. A reconciliation shows **Reconciled** only when both locks are closed on the current evidence.

Acceptance: a controller can close a row end-to-end; the same person asking twice is refused with the
reason; editing the underlying row invalidates both locks visibly; the audit trail grows by one hashed
entry per action.

---

## 7. What is live today

### 7.1 Verified in production (`94e83e3`, https://volt-console.onrender.com)

* Sign-in works (`user1` / `demo1-volt-2x26`); product view for PRD-05 is live from the warehouse.
* Five plates on one row; KPI strip all tagged `live`; events `28 of 201`; journals `1,443 of 7,738`;
  book balanced; gates `25/25`; close calendar BD0–BD7.
* Lineage for a verified event: 8 hops, 2 recorded, narrative generated from the same fields.
* Reconciliation tab: tie-out with two named sides (journals −1, FIM +1, instruments "not computed") and
  the process's reconciliations drillable with formulas.
* Governance: register self-audit `ok`, no problems, `files_root = /app`; three agents, none approved.
* Datasets: catalogs `samples`, `system`, `workspace`; no `undefined` name; no page errors.
* Tests: **1,177 passing / 115 files**; typecheck and build clean.

### 7.2 Changed in the shared Databricks workspace today

* **Created** `workspace.registry_close.fact_recon_break` (96 rows, labelled synthetic, seeded 20261208)
  and `databricks/16_build_recon_breaks.py` to reproduce it. Additive only; no existing table was modified.

### 7.3 Built, tested, **not deployed** (branch `feat/finance-table-first`)

* `server/breaks.ts` (live reader, close-day derivation, drill), `/api/gsib/breaks[/rows]`,
  `src/product/BreakInventory.tsx`, the break inventory replacing four empty charts.
* The notebook and the one-off build script agree on the rule; 12 anchor every 96 rows to the real quarter.
* One test in the new suite still asserts the wrong close day for `Recalculation` (BD6 vs the rule's BD2);
  the fix is a one-line expectation. Everything else passes.

---

## 8. Gaps and risks

| # | Gap | Severity | Note |
|---|---|---|---|
| 1 | **One posting quarter** in the book | High | All 8-quarter trends contain 1 real + 7 derived quarters; labelled, but a trend is thin evidence |
| 2 | Break inventory is **synthetic** | High | Deliberate, labelled, seeded; not a bank record |
| 3 | Charts not yet stripped everywhere | Medium | Dashboards partly done; other tabs still render charts (§6.8) |
| 4 | Reconciliation **double locks not built** | High | Design ready (§6.12) |
| 5 | **Lineage hop drill not built** | Medium | Design ready (§6.11) |
| 6 | Per-event control gates not joined | Medium | Gates are per product/portfolio today; the drawer says so |
| 7 | No interface/feed table | Medium | Layer 01 proves the system, not the feed name, last load or landed counts |
| 8 | Benchmark sources unsourced | Medium | Some APQC quartiles are labelled but not referenced; Gartner/Forrester/Foresight coverage thin |
| 9 | No tenant isolation / RLS | High (if multi-client) | Only line-of-business scoping exists |
| 10 | Cost per query not metered | Medium | Usage tab reports billing, not per-caller cost |
| 11 | Approvals not persisted across deploy | Medium | Approvals file lives on the service disk; state that plainly in the UI |
| 12 | Agents unapproved | Low (correct) | The register refuses to imply otherwise |
| 13 | Policy/OSFI references are internal only | Low | By design: no external links; internal knowledge models instead |

---

## 9. Roadmap

**P0 — controls before features (1 week)**
1. Finish the break test fix; merge and deploy the break inventory.
2. Double locks on reconciliation (§6.12) with tests for all seven rules.
3. Empty-state audit: every panel either reads or names what it cannot.

**P1 — the drilldown is the product (2 weeks)**
4. Lineage hop drill (§6.11) for all eight hops, real SQL per hop.
5. Strip the remaining charts into tables (§6.8), removing the chart code as each is replaced.
6. Datasets default catalog = `workspace`; per-table row counts.

**P2 — the evidence an auditor asks for (3 weeks)**
7. Interface/feed table: feed name, last load, records received vs landed, so layer 01 can be proved.
8. Per-event gate join from `ops_product_event_gate_results`, shown as a drillable list, not a number.
9. Benchmark overhaul: APQC/Celonis/Hackett plus Gartner/Forrester/Foresight, every figure cited.
10. Daily snapshot built **from Databricks**, with the same provenance tags.

**P3 — scale (later)**
11. Row-level security and tenant isolation; per-caller cost metering; SoD model over agent actions.

---

## 10. Questions for the expert

1. **Synthetic breaks**: is a labelled, seeded break inventory anchored to real quarterly value acceptable
   for a demo/architecture review, or must the first showing wait for a real recon feed?
2. **The single posting quarter**: should we extend the book (more periods in `fact_event`) before showing
   trends at all?
3. **Double locks**: is "two locks on the inventory row, hashed to its evidence" the right control, or
   should the lock sit on the *period's instance* of the reconciliation (row × period)?
4. **Close-day derivation**: should the close day live in the warehouse (per reconciliation) rather than
   being derived in the console from the category?
5. **Evidence standard**: is "declared vs recorded" the right distinction for audit, or does the auditor
   expect a formal lineage tool (e.g. Unity Catalog lineage as the sole evidence)?
6. **Agents**: which actor class may prepare a lock (agent or human analyst), given four eyes on approval?
7. **Charts**: is removing all charts right for a CFO audience, or should a small number survive where the
   shape matters (distribution, ageing curve)?
8. **Multi-client**: do we need RLS/tenant isolation in this build or is single-bank acceptable?

---

## 11. Appendix

### 11.1 API surface (product screen)

`/api/healthz` · `/api/login` `/api/logout` `/api/me` · `/api/access/*` · `/api/audit` `/api/audit/verify`
`/api/gsib/summary|products|stages|fim|pipeline|search` · `/api/gsib/products/:id/view|route|architecture`
`/api/gsib/events/:id/card` · `/api/gsib/lineage/event/:id` · `/api/gsib/standards/:code`
**`/api/gsib/breaks`** · **`/api/gsib/breaks/rows`** · `/api/taxonomy/recon-variance|reconciliations|variances|attestations|sources`
`/api/model-risk/registry[/:id][/approve]|approvals` · `/api/warehouse/status|probe|statement`
`/api/benchmarks/*` · `/api/finance/*` · `/api/usage/*` · `/api/retrieval/*`

### 11.2 File map (the parts that matter)

| File | What it owns |
|---|---|
| `apps/volt-console/server/liveView.ts` | The product payload: 13 parallel warehouse reads, 60 s cache, per-figure provenance |
| `server/lineage.ts` | Eight-hop lineage, declared vs recorded, narrative generated from the fields |
| `server/breaks.ts` | Break inventory reader, close-day derivation, drill rows |
| `server/taxonomy.ts` | Reconciliation/variance inventory, `closeStage` placement rule, close calendar |
| `server/productView.ts` | Product payload route (live only; 502 on failure) |
| `server/agentRegistry.ts` | Model-risk register, file hashing, approvals, self-audit |
| `server/audit.ts` | Hash-chained audit trail |
| `server/access.ts` | Roles, line-of-business scope, actions |
| `src/product/*.tsx` | The twelve tabs, the plates, the tabs' tables |
| `src/components/EvidenceDrawer.tsx` | Seven-tab evidence drawer |
| `src/components/ReconInventory.tsx` | Drillable inventory rows with formulas |
| `src/product/BreakInventory.tsx` | Break tables and drill (new, undeployed) |
| `src/reconFormula.ts` | One arithmetic per reconciliation pattern |
| `src/datasetRows.ts` | Statement-row reading and identifier assembly |
| `databricks/16_build_recon_breaks.py` | The seeded break generator (pipeline) |

### 11.3 Verification commands

```bash
# repo
cd apps/volt-console
npx tsc --noEmit -p tsconfig.json && npx vitest run && npm run build

# live
curl -s https://volt-console.onrender.com/api/healthz          # sha + mode
# sign in, then in the browser console:
#   fetch('/api/gsib/breaks').then(r=>r.json()).then(console.log)
#   fetch('/api/gsib/products/PRD-05/view').then(r=>r.json()).then(o=>o.byFigure)

# warehouse (from a machine holding DATABRICKS_HOST/TOKEN/WAREHOUSE_ID)
python databricks/21_run_notebook.py databricks/16_build_recon_breaks.py \
  --catalog workspace --schema registry
```

### 11.4 Credentials handling

The service holds `DATABRICKS_HOST`, `DATABRICKS_TOKEN` and `DATABRICKS_WAREHOUSE_ID` as Render
environment variables. The token is never returned by any route; the host is reported as an origin, with
any pasted page path named and dropped. `apps/volt-console/.env` on the review machine holds the same
three values for one-off runs; it is git-ignored and must not be committed.
