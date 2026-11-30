# 2026-11-30 - Architect screen rebuilt as the visual wireframe

Rakesh on PR #210: "I don't see any graphs and visuals and everything feels very words... product should be a dropdown and we should be able to pick more than 1 product, what happened to the wireframe". Also: the Ask VOLT preset-question buttons navigated to another screen (like the diagram feature) - confusing; the assistant should be a sidebar.

Rebuilt in this PR (feat/solution-architect-visuals):

- `solution.product_list` + `/v1/tools/list_products`: the picker's source (segment, representative code, treatment, contract count) from the loaded model. `product_list(store)` is ledger-agnostic by design; the chart is shared, lifecycle traces apply the ledger.
- Console `GET /api/ledger/products` and `/api/ledger/solution?products=A,B` (parallel per-product lifecycles, per-product errors, max 6).
- `SolutionArchitect.tsx` rebuilt as the wireframe: multi-select product dropdown with a books-at-a-glance focus row; clickable stage cards (event types grouped into lifecycle stages, empty stages dropped); the 3-column visual pipe (business event -> accounting rules -> GL posting) with arrow connectors and a balanced/does-not-balance badge on the focused contract's stage legs; real charts (event-volume bars, DR/CR paired bars, top-contract bars, GL-tie segment bar); zone-grid architecture with node click-through; Data & lineage tab.
- `SolutionAssistant.tsx`: the VOLT assistant as a docked sidebar on the screen itself, reusing `/api/finance-model/chat` and grounded by a `solution-architect-context.md` attachment built from the focused lifecycle (product, tie, rules, stages, KPI formulas). Drilldowns seed-and-send a question into the sidebar instead of navigating away. Preset questions are one small row; the text box is primary.
- `onAsk` (jump to console chat) removed from the Architect screen.

Second pass same PR, from Rakesh's screenshot of the wireframe ("DONT FORGET"): the caption bar is back (play/pause auto-tour through the stages, optional browser-voice narration preferring female English voices, captions built only from the lifecycle's own numbers via `stageCaption`), the rules column shows numbered rule cards, the posting column is the full `ACCOUNT | NAME | DR | CR` table with the green "Balanced: 0.00 variance" badge (`PostingTable`), and the exception/suspense simulation is a toggle in the posting column: `applySuspense` parks the smallest leg in `2999-999 Unallocated suspense [Illus.]`, the books stay balanced (that is the point of suspense), and "Auto-resolve & reclass to GL" clears it. The S4/Oracle skin switcher from the prototype stays out - banned, ERP-agnostic.

Verified: tsc clean, vitest 8/8 solution + 24/24 ledger/chat, build ok, unicode check ok, pytest test_solution 7/7.
