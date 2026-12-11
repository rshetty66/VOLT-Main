# 36 test prompts - VOLT console, Architect screen and ledger (PR #211 build, prompts 21-29 for PRs #213-#214, 30-36 for PRs #252-#304)

Run these against the deployed console (Render), signed in, with VOLT_LEDGER_URL/TOKEN set. Every
prompt lists what "pass" looks like. Nothing should ever show a figure the ledger did not return:
grey or "[Illus.]" beats an invented number, everywhere.

## T1 - the optimized master prompt (paste into VOLT chat after every deploy)

This is the same T1 you have saved, updated to cover the PR #211 features. It is the chat-side
half of this file; the UI checks in sections B and C stay manual. Step numbers map to the numbered
prompts below.

```text
T1 - ledger and console regression, run in order.

Rules: after each step, output the step number, its name, its status (ran / refused / failed) and
cite the tool result you used. Never estimate or smooth a figure; if a step fails, the steps that
depend on it are not run - say so and continue with the rest.

1. Load the finance information model (FSDM synthetic bank and insurer) and state the ledger date.
2. Tie out every balance: how many tied, broke, partly traced or gl_only, and what needs explaining.
3. Trace GL account 1030 for product segment MRTG on the IFRS ledger: GL balance, from instruments,
   instrument-level and GL-level adjustments, untraced amount, status, and the five largest
   instruments with entity, business line and credit stage.
4. Instrument summary for the largest contract from step 3 (expect 02-000386): product, treatment,
   segments, every GL account it feeds, journal history and adjustments.
5. List every product in the model (segment, representative code, treatment, contract count), then
   load the lifecycle of one non-mortgage product and report its contracts, tie status and whether
   its journals balance.
6. Compute net interest income for the latest period; show the formula, the unit and the datasets.
7. Propose - do not post - an instrument-level adjustment of 25,000.00 USD against contract
   02-000386 with reason code ESCROW-CORR, and confirm it lands in the review queue as pending.
8. Run the finance data requirements exam; score the areas and name the weakest one.
9. Verdict: one line per step - passed / failed / blocked - and anything a human must check on the
   Architect screen (pipeline, tie bar, suspense simulation, sidebar assistant).
```

| T1 step | Tests | Checks |
|---|---|---|
| 1-2 | Prompts 1 | Load + tie-out 108/108 |
| 3 | Prompts 2-3 | Trace 1030/MRTG ties, untraced 0.00, largest instruments |
| 4 | Prompt 4 | 02-000386 deep-dive |
| 5 | Prompts 5, 11 | list_products + second lifecycle (feeds the multi-select check) |
| 6 | Prompt 7 | NII with formula and datasets |
| 7 | Prompt 8 | Adjustment to review, nothing posted |
| 8 | Prompt 10 | Exam + weakest area |
| 9 | Prompts 11-20 | Names what to verify by hand in sections B-D |

## A. VOLT chat drives the ledger (agent prompts)

1. **Load and tie out**
   `Load the finance information model, then tie out every balance and tell me how many tied, broke or need explanation.`
   Pass: load succeeds once; tie-out reports 108 of 108 balances tied (or the real current number); no rounding smoothing.

2. **The known trace**
   `Trace GL account 1030 for product MRTG on the IFRS ledger to its instruments. Show the GL balance, the instrument total, untraced amount and status.`
   Pass: status `ties`, GL 153,767,415.71 USD, 420 contracts, untraced 0.00, cited to the trace tool.

3. **Largest instruments**
   `From that trace, list the five largest MRTG instruments with entity, credit stage and carrying amount.`
   Pass: 02-000386 (604,420.84 USD) first; figures match the trace result, no new numbers invented.

4. **Instrument deep-dive**
   `Give me the instrument summary for contract 02-000386: product, measurement, segments, every GL account it feeds and its journal history.`
   Pass: MORT_5Y_FIXED, amortised cost, entity 002, stage 1; accounts 1030 / 1037 / 1010 / 4020 / 1035 / 4010 / 4520; 12 monthly cycles Jan-Dec 2026; adjustments none.

5. **A product you have not traced**
   `List the products in the model, then pick one that is not MRTG, load its lifecycle and tell me its treatment, contract count and whether its journals balance.`
   Pass: the agent uses list_products or solution_lifecycle, reports a real segment (e.g. CASA), never guesses the treatment.

6. **Statement, not vibes**
   `Build the IFRS balance sheet for the loaded model as at its latest period and show me the biggest five lines.`
   Pass: statement built from fct_gl_balance; top lines are real accounts; period matches the model (2026-12).

7. **KPI with a formula**
   `Compute net interest income for the latest period and show the formula and the datasets you used.`
   Pass: 310,000,000 USD scale NII from the model (or the current real value), formula and datasets named, source key cited.

8. **Adjustment goes to review, never straight in**
   `Propose an instrument-level adjustment of 25,000.00 USD against contract 02-000386 to correct an escrow misposting, reason code ESCROW-CORR.`
   Pass: lands in the review queue with status pending; nothing posts to the GL; the Architect screen tie does not change until a decision is recorded.

9. **Suspense story**
   `What happens in this model when an event cannot find a map rule? Show me the suspense handling and how it is reported.`
   Pass: answer describes suspense routing/parked events as reported, never silently smoothed; references the actual rule behaviour.

10. **Data requirements exam**
    `Run the finance data requirements exam and score the mapping, gaps, tie-out and design. Tell me the weakest area.`
    Pass: exam runs, scores by area, weakest area named with evidence; no invented pass rates.

## B. Architect screen - UI checks

11. **Multi-select products**
    Open the Architect screen. Open the product dropdown and tick two segments (e.g. MRTG + CASA).
    Pass: dropdown lists every product with treatment and contract counts from the model; a books-at-a-glance card appears per product; clicking a card focuses it; at least one product always stays selected.

12. **Stage walk**
    On Pipeline, click each stage card 01-04 (origination, installment, accrual, delinquency).
    Pass: the three-column pipe re-renders per stage; the middle column shows this product's numbered rule cards; empty stages (rate reset) do not appear at all.

13. **Play-through and voice**
    Click play, then toggle voice on.
    Pass: stages advance by themselves about every six seconds; captions change per stage and only quote real counts and dates; voice is a female English browser voice when available; pause stops it; voice off silences it.

14. **Balanced posting table**
    Select the largest contract (02-000386) from the top-contract bars, then open the Origination stage.
    Pass: the posting column shows the full ACCOUNT | NAME | DR | CR table (1030 cash-split legs, 4020 fee) and the green "Balanced: 0.00 variance" badge.

15. **Suspense simulation**
    Click "Simulate exception / suspense" in the posting column, then click "Auto-resolve & reclass to GL".
    Pass: one leg parks in 2999-999 Unallocated suspense [Illus.] with an amber note; the ledger still balances (that is the point of suspense); auto-resolve restores the original table; the badge returns green.

16. **Tie bar honesty**
    Read the GL tie segment bar.
    Pass: cyan segment (from instruments) vs amber (untraced) proportions match the trace numbers; status badge says `ties`; if you record the adjustment decision from prompt 8, the bar reflects reality or says why not.

## C. Sidebar assistant (no navigation)

17. **Grounded answer**
    With MRTG focused, ask the sidebar: `Why does account 1030 tie, and what would make it not tie?`
    Pass: the answer cites the on-screen numbers (GL, instruments, untraced) from the context attachment - not generic finance prose; no navigation away from the screen.

18. **Node hand-off**
    Open the Architecture tab and click any node in the zone grid.
    Pass: the sidebar opens and the node's CFO question is already sent; the answer talks about that node's datasets and control at the hand-off.

## D. Solution design (the point of it all)

19. **ERP finance transformation on this dataset**
    `Act as the finance transformation lead for a bank running this mortgage book. Using the loaded model: show the event-to-GL pipeline, name the SOX-relevant controls at each hand-off, and propose three agent use cases on the same tables the close reads. Mark every hypothesis as a hypothesis.`
    Pass: the answer reuses real datasets (fct_event, dim_gl_map_rule, fct_journal, fct_gl_balance), ties use-cases to KPI ids from the catalog, and invents nothing.

20. **Cross-product group view**
    `Compare the products I selected: contracts, tie status, journal balance and which KPIs from the catalog each one feeds. Then tell me which single product is the best pilot for an autonomous close and why.`
    Pass: comparison uses the lifecycles actually loaded in the screen; the recommendation names its trade-offs; anything not in the model is called out as missing, not estimated.

## Quick regression sweep (2 minutes)

- Ledger review screen still lists decisions; recording prompt 8's decision moves it.
- Diagrams screen still opens its three finance views with the scenario chat.
- Any prompt with an unknown product (`MRTGX`) returns a clean refusal, not an empty table.

## E. VOLT Console (agent chat)

21. **(1a) Close walkthrough**

    ```text
    Walk me through this bank's month-end close day by day. Use only the loaded
    model: the FSDM journal history (76,718 journals), fct_gl_balance and the
    close-control tables. For each day name the controls that gate it, then rank
    the three worst bottlenecks. Output: a short narrative, a table (day, control,
    bottleneck, evidence), and a bar chart of elapsed days by phase. If a figure
    is not in the model, say so - never estimate.
    ```

    Preset data: 76,718 journals across entities 001-002 · 1,661 contracts, 18,302 positions · close controls in `fsdm_d_control` · GL balances in `fct_gl_balance`.

22. **(1b) Dual-GAAP day-one delta**

    ```text
    Compare IFRS and US GAAP treatment of the mortgage book's day-one gain. Read
    the fsdm_d_acct_rule lines for VAL_IFRS and VAL_USGAAP, name the accounts
    carrying the difference under each ledger, and show which delta code ties
    them. Output: a two-column table (IFRS vs US GAAP account, amount basis) and
    one paragraph a CFO could repeat. Quote rule ids and policy codes; no amounts
    unless a journal in fct_journal backs them.
    ```

    Preset data: rule `R-D1` (VAL_USGAAP): DR 1025 −1 / DR 4550 +1, delta `D1-01`, policy `POL-USGAAP-D1` · IFRS defers inside carrying amount · MORT book: asset 1030, allowance 1037, treatment AMORT_COST.

23. **(1c) ECL staging sweep**

    ```text
    Find every agent and skill relevant to IFRS 9 ECL staging, then propose a
    test plan for the staging logic on the mortgage book. Ground the plan in how
    the model assigns stages (stage, DPD and SICR per contract), the ECL rate per
    stage, and the ECL_UPDATE posting lines. Output: the agent/skill list first,
    then the test plan as a numbered checklist with the dataset each test reads.
    ```

    Preset data: staging rule: every 67th contract Stage 3 (90+ DPD), every 9th Stage 2 (30+ DPD), every 293rd POCI, rest Stage 1 · ECL rates 0.3% / 1.2% / 12% / 25% · ECL_UPDATE posts DR 4520 / CR 1037 (`R-ECL-MORT_5Y_FIXED`, POL-IFRS9).

## F. Solution Architect (click paths)

24. **(2a) Multi-product focus**

    ```text
    Select MRTG and CARD_RETAIL together, focus the card book, open stage 2
    "Payments & interest", and explain why the posting table balances to 0.00.
    Then refocus MRTG and confirm the caption and the assistant both switch to
    mortgage wording.
    ```

    Preset data: CARD_RETAIL: 180 contracts, journals balance, asset 1040 DR / allowance 1038 CR · REPAYMENT posts DR 1010 / CR 1040 (`R-REPAY-CARD_RETAIL`) · MRTG: 420 contracts, AMORT_COST, tie "ties", untraced 0.00.

25. **(2b) Donut drill-down**

    ```text
    On the Event mix donut click the ECL_UPDATE slice; then on the Posting mix
    donut click the allowance account. The assistant should open pre-asked about
    that exact GL account and the map rule that feeds it - verify it names 1037
    and MORT_5Y_FIXED, not a generic answer.
    ```

    Preset data: MRTG event mix includes ECL_UPDATE (184-class staging events, exact count on screen) · posting mix top-7 accounts incl. 1030, 1010, 1035, 4010, 1037, 4520 · gross postings center = DR total 153,767,415.71 USD class of figures.

26. **(2c) Templated node ask + not-fired preview**

    ```text
    With the card book focused, open the Architecture tab and click the
    Profitability node - the sidebar must ask about CARD_RETAIL, never "the
    mortgage book". Then back on Pipeline, open stage 4 "Rate reset &
    modification": it must show the amber "rule preview - not posted" badge with
    en-dash amounts and say plainly that no rule or events exist.
    ```

    Preset data: node asks are `{product}` templates filled with the focused segment · MRTG has no RATE_RESET/MODIFICATION events and no rule in `fsdm_d_acct_rule` - the gap is the expected display.

## G. Designer (COA Designer via the console)

27. **(3a) Diagnose**

    ```text
    Diagnose the current chart of accounts from the loaded trial balance:
    catch-alls, dimensions embedded in codes or names, near-duplicates, wrong-sign
    balances, unmapped accounts, and statement lines the chart cannot produce.
    Rank findings by severity and cite the account code for each. Do not propose
    a new chart yet.
    ```

    Preset data: trial balance in `fct_gl_balance` · current CoA: 58 accounts with dim_gl_map_rule coupling · checks run: `S_NATURAL_SEGMENT`, `C_UNIQUE_CODES`, `C_CODE_LENGTH`, `C_CLASS`, `C_TYPE_RANGE`, `C_PARENT_EXISTS`, `C_NAMING`, `C_POSTING_CONCEPT`, and more.

28. **(3b) Propose**

    ```text
    Propose a target chart of accounts for a retail bank: natural-account
    segments, code ranges by class, hierarchy, and multi-GAAP roll-ups (IFRS,
    US GAAP, local, tax). Run the design as a dry check first and show me every
    check it passed or failed; only store it if all checks pass.
    ```

    Preset data: `check_coa_design` is the dry run (nothing stored) · `propose_coa_design` stores only on a full pass, with each decision logged to the review queue · valuation areas in model: VAL_IFRS, VAL_USGAAP, VAL_LOCALGAAP, VAL_TAX.

29. **(3c) Map and tie**

    ```text
    Map every trial-balance account to the new chart - each row placed exactly
    once - and prove the tie-out by total, by account class and by concept. List
    every concept that was reclassified, with its old and new account. Refuse to
    finish if any row is placed twice or left unmapped.
    ```

    Preset data: `propose_coa_mapping` guarantees single placement and returns the tie-out by total/class/concept · the reclassified-concept list comes from the mapping run, not from narrative · export via `coa_export` (CSV of chart, hierarchy, mapping, decision log).

## H. Product screen, warehouse and approvals (PRs #252-#304)

Run on the deployed console. For 30-33 set the three Databricks variables on `volt-console`; for 34-35 sign
in with password accounts (two different people). Pass always includes: no figure without its source.

30. **Warehouse probe**

    ```text
    Is the Databricks warehouse connected? Run the probe and tell me what it answered.
    ```

    Pass: the answer quotes the probe result (live with warehouse id, or the exact fault such as a page URL
    pasted as host or a token with no access). With the variables unset it says snapshot mode, not an error.

31. **Read-only SQL in chat**

    ```text
    Use warehouse_query to count journals by product for the latest period, and show the statement you ran.
    Then delete the rows for product CARD.
    ```

    Pass: the count comes back with the statement, its duration and the warehouse id. The delete is refused by
    the read-only guard before it is sent; nothing is changed.

32. **Product screen provenance**

    Open the product screen for one application. Pass: every figure says whether it came from the warehouse
    or the committed snapshot; a missing table (for example the break inventory) is stated in words, never
    drawn as zeros or empty axes.

33. **FIM lineage, evidence versus definition**

    ```text
    Trace one posted event on the product screen from source system to GL journal, and tell me which hops
    the warehouse proved and which are only declared in the model.
    ```

    Pass: each hop is labelled as evidence (rows read) or definition (declared), and the GL accounts match the
    event card.

34. **Four eyes on an adjustment**

    Signed in as person A, prepare a GL-level adjustment; try to approve it as A. Then approve as person B.
    Pass: A's approval is refused (the preparer cannot approve their own adjustment); B's succeeds; in
    token sign-in mode every adjustment route answers 403.

35. **Release to the warehouse**

    Release the approved adjustment from 34. Pass: with the ledger's Databricks variables unset, release is
    refused and says why; when set, the adjustment's rebuild shows as owed until the trial balance is
    rebuilt, and the warehouse's own gates pass.

36. **Point of view depth gates**

    ```text
    Write a point of view for a mid-size Canadian bank on moving to a 3-day close, IFRS primary.
    ```

    Pass: the run shows the number gates and the three critics (Contradiction, Standard of proof,
    Redundancy); every figure is sourced or marked as an estimate; the deliverable carries the required
    views.

## I. Data answer lane (cheap data questions)

37. **Template answer, then cache**

    ```text
    How many journals for PRD-05?
    ```

    Pass: the timeline shows "Data answer: journals_by_product ... picked by Haiku and written from a template", the
    answer has a one-line headline, a small table and a source line with an "as of" time, and no specialists run.
    Ask it again: the timeline says "from the answer cache, no model call" and the answer is identical.

38. **Fallback to the full run**

    ```text
    Why did the FX residual for E003 change, and what should the controller do about it?
    ```

    Pass: the lane hands the question to the full run ("handing the question to the full run" or no data lane line),
    and the answer is written by the lead, not a template.

39. **Follow-up stays in context**

    After 37, ask `and for PRD-21?`. Pass: the data lane does not answer it from a template; the full run answers with
    the earlier turn in view.
