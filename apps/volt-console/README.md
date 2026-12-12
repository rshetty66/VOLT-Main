# VOLT Console

A browser front end for the VOLT plugin: a React UI and a Node API that run VOLT's agents on the Claude API.
It reads `plugins/volt` directly, so the console and Claude Code use the same agents, workflows and skills.

```
React UI (Vite) --SSE--> Node API (Express) --> Claude Messages API (streaming tool loop)
  Console, Workflows       orchestrator.ts        Rudra -> consult_agent x N (parallel)
  Agents, Skill Finder     tools.ts                     -> find_agents / find_skills / load_skill
  Services, Analytics      catalog.ts  <-- plugins/volt (agents/*.md, skills/, data/*.json)
  Capability Health        analytics.ts (APQC benchmarks, maturity, NPV/IRR, value case)
  Templates                templates.ts (formatting extracted from uploaded Office templates)
```

## Views

| View | What it does |
|---|---|
| Agent Console | Rudra routes a request across the 236 agents, runs specialists in parallel and synthesises one deliverable. You can also chat with any single agent |
| Workflows | Describe the request in one box. VOLT folds relevant scoping questions into an editable brief before launch. Phases run in order, agents in parallel within a phase, then Rudra synthesises |
| Reference | Browse specialists in Agent Registry or find matching skill packs by task in Skill Finder. Both directories open only from Reference; the chat composer still has its own agent picker |
| Services | The 60-service catalogue with coverage ratings; each service launches its workflow |
| Analytics | APQC benchmark positioning and a finance transformation value case. Agents call the same deterministic tools for every figure |
| Templates | Upload a Word, Excel or PowerPoint template; VOLT extracts its theme colours and fonts, styles, page setup, slide layouts, cell styles and number formats into a formatting guide. Pick a template in the top bar and every agent in a run applies it |
| Capability Health | What the registry references against what the plugin ships |
| Project memory | Key facts, decisions and client context for the project chosen in the top bar. Every chat in the project reads them |
| Chats | The project's chats, saved on the server and kept for good. A chat untouched for `VOLT_ARCHIVE_DAYS` (default 30) moves to Archived: still searchable and restorable, never deleted automatically |
| Knowledge base | The project's uploads (files attached in its chats or added here, up to 25 MB) plus web pages and PDFs added by URL. The agents search it with `search_knowledge` (keyword search, no embeddings) and cite each passage by file and page |

Projects, chats and uploads live on the data disk (`VOLT_DATA_DIR`, default `data/`: `projects/` and `uploads/`). URL
sources are fetched once, on request, over http(s) on ports 80 and 443 only; a name that resolves to a private,
loopback, link-local or metadata address is refused at connect time.

## Run it

```bash
cd apps/volt-console
npm install
cp .env.example .env   # set ANTHROPIC_API_KEY for live mode; leave it empty for demo mode
npm run dev            # API on :8787, UI on http://localhost:5173
```

Production: `npm run build && npm start` serves the built UI and the API together on `PORT` (default 8787).

- **Demo mode** (no credentials, or the *demo* toggle on) runs offline. Routing, the Skill Finder, benchmarks and
  workflow sequencing are real; agent prose is assembled from the registry and labelled as simulated.
- **Live mode** uses adaptive thinking, streamed progress updates, prompt caching and server-side refusal fallback.
  Set `VOLT_FALLBACKS=off` behind a gateway, Bedrock or Vertex. Effort is `high` for Rudra and `medium` for
  specialists (`VOLT_ORCHESTRATOR_EFFORT`, `VOLT_SPECIALIST_EFFORT`).
- **Model routing** (`server/router.ts`) runs each step on the cheapest model that does it well. One short Haiku call
  triages each new request: Opus leads client deliverables (assessments, designs, business cases, roadmaps), Sonnet
  answers direct questions, and triage picks Opus when unsure. Triage runs on every message, so a chat that starts
  simple moves up to Opus when it turns into a deliverable; it never moves down. High-stakes finance work (chart of
  accounts, GAAP and IFRS, business or value cases, consolidation, CECL) skips triage and runs on Opus for the lead and
  every specialist. Otherwise quick files and calculations, specialists, workflow phases and single-agent chats run on
  Sonnet; workflow synthesis runs on Opus; images are read by Haiku. A scope answer asking for a file (deck, Word, Excel, HTML) or Deep
  depth puts the lead on Opus. The **Opus** switch in the header puts every step on Opus. If triage fails, the deliverable rule decides. Every model call is priced at list price: the Token
  usage page shows the estimated cost per chat and per model, and the host log ends each run with
  `models: <model> calls= in= out= cache= usd=`. `VOLT_ROUTING=off` puts every step on the Opus-tier model;
  `VOLT_MODEL_HAIKU`, `VOLT_MODEL_SONNET` and `VOLT_MODEL_OPUS` (or `VOLT_MODEL`) change a tier's model.
- **GPT, Grok and Mistral-hosted models for specialists.** Set `OPENAI_API_KEY`, `XAI_API_KEY` and/or `MISTRAL_API_KEY` and a **Specialists** selector appears in the header: Claude (default), Auto, GPT, Grok or Mistral. GPT and Grok run through one Responses API adapter (`server/responsesLoop.ts`, stateless, `store: false`); Mistral La Plateforme (which also hosts Zai GLM and DeepSeek models) runs through a chat-completions adapter (`server/chatCompletionsLoop.ts`). Only specialist workstreams and workflow phases move: the lead keeps the Claude conversation, and high-stakes finance briefs and the Opus switch stay on Opus. The decision per brief weighs (1) outcome - high-stakes finance work always stays on Claude Opus, (2) capability fit - code-like briefs go to a coding model, (3) token cost - the cheapest healthy arm that fits runs the step. The Mistral engine arms are Mistral Large (`VOLT_MODEL_MISTRAL`, default `mistral-large-4-0`) for heavy briefs, DeepSeek (`VOLT_MODEL_DEEPSEEK`, default `deepseek-v4-1-flash-1017`) for code-like briefs, and GLM 5.3 Flash (`VOLT_MODEL_GLM_FLASH`, default `zai-glm-5-3-flash`) for light ones. Auto sends code-like briefs to the Grok coding model (`VOLT_MODEL_GROK_CODE`, then DeepSeek) and the rest to DeepSeek, then GPT (`VOLT_MODEL_GPT`), Mistral Large, then Grok (`VOLT_MODEL_GROK`) when there is no cheaper key. If a provider refuses a model before it answers, that step reruns on Claude and the model is skipped for the rest of the process. Web research and the VOLT Ledger tools stay on Claude. List prices (USD per million tokens, input / output, November 2026): Sonnet 2 / 10, GPT-6.2 Sol 2 / 10, GPT-6.1 Terra 1 / 5, Grok 4.3 1.25 / 2.5, Grok 4.7 2 / 6, Grok Code Fast 1 / 2, Mistral Large 2 / 6, DeepSeek V4.1 Flash 0.3 / 1.2, GLM 5.3 Flash 0.15 / 0.6 (Mistral-hosted prices are conservative estimates; La Plateforme's invoice is the bill).
- **Data answer lane.** A plain data question (no deliverable, file, attachment or follow-up) is answered from a
  metric set before any large model runs: first the answer cache (same question on the same data, no model call),
  then one short Haiku call that picks a metric and filter, with the answer written from a template and a source line
  naming the Databricks tables and their "as of" time. Questions no metric answers go to the normal run. The metric set
  (`server/dataMetrics.ts`) starts from the committed snapshot and is re-read from Databricks with the
  `build_console_snapshot.py` statements every `VOLT_METRICS_REFRESH_HOURS` (default 6) when the warehouse is
  configured. The host log has one `[data] lane=cache|template|fallback` line per data question. `VOLT_DATA_LANE=off`
  turns the lane off.
- `VOLT_PLUGIN_DIR` points at a different copy of the plugin (default `../../plugins/volt`).
- `VOLT_TEMPLATE_DIR` is where uploaded templates and their profiles are kept (default `data/templates`, git-ignored).

## Research engine (URES v1)

Every deliverable is built to be audited, not just read. A run is classified Quick, Standard, Deep or Exhaustive from the request's wording, and the answer must stand on evidence the console can check.

- **Source register.** Each tool result the agents can rely on (an APQC benchmark, a calculation, a VOLT skill pack) is recorded with a key (`S01`, `S02`, ...) and returned to the model with that key. `S01` is always the client's own request. The model may cite only those keys; anything unsupported must be tagged `[INFERENCE]` or `[ASSUMPTION]`. The register is appended to every download from the record, not written by the model.
- **Confidence.** Findings carry `(Confidence: HIGH|MEDIUM|LOW, as of YYYY-MM)` from `0.40 evidence + 0.25 source quality + 0.20 recency + 0.15 agreement` (`shared/research.ts`).
- **Gates, checked by code** on every draft: G1 citation (no keys outside the register, few uncited figures), G2 source diversity, G3 contradictions, G4 confidence and residue, G5 method and gaps, G6 deliverable, G7 number provenance. A failed draft goes back once with the gate messages. The run header shows `tier, sources, gates passed`.
- **Number provenance (G7).** A figure stated with no source key and no tag is checked against every figure the run's own tools returned, compared by magnitude: "42 million" meets `42000000`, and a rounding difference (42.1 against 42.0 million) still matches, so the gate is precise about invention and indifferent to phrasing. It fails when the number came from nowhere, and the fix is to use the figure a tool returned or tag the claim `[INFERENCE]` or `[ASSUMPTION]`. Deterministic, no model call: the console shows it beside the other gates, and `npm run eval` scores it. `shared/provenance.ts` holds it.
- **Critics: three, in parallel, on every deliverable.** Contradiction (two claims that cannot both be true), standard of proof (would a reviewer at a bank act on this as written), redundancy (what to cut). Each is a fresh-context call that never saw how the draft was made, and each returns findings only, never a rewrite. Their findings join the failing gates in the single hand-back the partner review performs, so a fluent draft that passes every mechanical check still has to survive three hostile readers. `shared/critique.ts` holds the charters; `server/critics.ts` runs them.
- **Output.** A sixth section, `## 6. Evidence and method` (scope and method, evidence map, contradictions, gaps, residue), and a **Research bundle (.zip)** download: query, full report, executive brief, contradictions, residue, `sources/registry.jsonl`, gate results and the search log.
- **Web sources** are on by default (`VOLT_WEB_RESEARCH=off` turns them off). On Claude, every agent gets the API's `web_search` and `web_fetch`; on Mistral-hosted models, the platform's built-in `web_search` runs before the answer. Each page found or read joins the register with its URL, and when the answer cites a page through the API's own citations, the console adds that page's key after the sentence. A key therefore always points at a page that was retrieved; the model is told never to type a URL, and to search before marking anything `[Verify]`. Cost: USD 10 per 1,000 Claude searches plus tokens (a fetch costs only tokens); the Mistral search bills on the La Plateforme side. `VOLT_WEB_MAX_SEARCHES` (default 20) is a soft cap per run, so about USD 0.20 of searches at most. The organisation's admin must also allow web search and web fetch in the Claude Console. Switching "Web search (cited)" off on the prompt review screen removes the web tools for that run (`web: false` on `/api/run`); it cannot turn web on when the server setting is off.
- **AnimationChart** is opt-in: set `ANIMATIONCHART_API_KEY` (AnimationChart, Profile, Connect AI, Create key) and a request that asks for an animated chart or diagram gives the lead agent the AnimationChart MCP server through Claude's MCP connector. The agent returns the AnimationChart editor link. Without the key, on any other request, or if the server fails, VOLT draws its own charts. AnimationChart stores the diagrams in its own cloud (Supabase, region not stated) and publishes no SOC 2 or ISO 27001, so the agent is told to send only labels and figures, never client names or identifiers; check with the client before using it on client data.
- **Rendered pages** for the knowledge base are opt-in: set `SCRAPEGRAPH_API_KEY` and a URL the plain fetch cannot read (a page built by JavaScript, or a site that answers 401, 403, 429 or 503) gets one try through ScrapeGraph's browser, with the same URL checks first. Only the public URL goes to ScrapeGraph. Cost: 1 credit per page, failed calls free; the free plan's 500 credits cover normal use. Check ScrapeGraph's data terms before adding client-confidential links.

Not built: BUILD mode (generating a skill package), parallel retrieval by axis, the four adversarial critics, and per-domain source ladders. The gates and one review pass stand in for the critics.

## Templates

Accepted: `.docx`, `.dotx`, `.xlsx`, `.xltx`, `.pptx`, `.potx`, up to 25 MB. Macro-enabled files are refused.

| Endpoint | Purpose |
|---|---|
| `POST /api/templates` | Upload: the file as the raw request body, its name in an `X-File-Name` header (URL-encoded) |
| `GET /api/templates` | List uploaded templates |
| `GET /api/templates/:id` | The formatting profile and its Markdown guide |
| `GET /api/templates/:id/original` | Download the uploaded file |
| `DELETE /api/templates/:id` | Remove a template |

A run request with `templateId` attaches that template's guide to the request every agent receives. Agents can also call
the `list_templates` and `get_template` tools. Uploads are untrusted: the package is read with a bounded ZIP reader
(no ZIP64 or encrypted parts, 20 MB per part, 64 MB in total), XML with a DOCTYPE is refused, entities are not expanded,
and macros and media are never read. The sample templates used by the tests are rebuilt with
`python3 tests/fixtures/make-templates.py`.

## Access control

The API listens on `127.0.0.1` by default. To expose it (a Codespaces Public port, a shared host), set a token first:

| Variable | Effect |
|---|---|
| `VOLT_HOST` | Bind address. Anything other than loopback needs `VOLT_ACCESS_TOKEN`, or the server refuses to start. |
| `VOLT_ACCESS_TOKEN` | At least 16 characters. Every `/api` route except `/api/healthz` then needs `Authorization: Bearer <token>`, or the cookie that `GET /api/login?token=<token>` sets (open that URL once in the browser). |
| `VOLT_AUTH_MODE` | Default `token`. `username` switches the sign-in screen to a username with NO secret and lets a public bind start without a token. Anyone who can reach the URL can then use the Claude API key, so use it only where the host already restricts access. If `VOLT_ACCESS_TOKEN` is also set it still works as a Bearer token. |
| `VOLT_ALLOWED_USERS` | Optional, with `VOLT_AUTH_MODE=username`: comma-separated names allowed to sign in (case-insensitive). A guessable list, not a password. |
| `VOLT_ALLOWED_ORIGINS` | Comma-separated extra origins allowed to make write requests. Same-origin is always allowed. |
| `VOLT_RATE_LIMIT` | Requests per minute per client on the routes that spend Claude tokens (default 30). |

Conversation ids are issued by the server, expire after 6 hours idle, and only one run can use a conversation at a time.

## BigQuery warehouse tools

With `VOLT_BIGQUERY=on`, `BIGQUERY_PROJECT_ID` and a read-scoped `BIGQUERY_ACCESS_TOKEN` set, chat gets four `bigquery_*` tools: `bigquery_datasets` and `bigquery_schema` to discover tables and columns, `bigquery_lineage` to answer "where does this number come from" (joining FSDM lineage flows when the table is part of the finance model), and `bigquery_query` to run ONE read-only SELECT — the model converts the user's plain-language prompt into SQL, runs it, and answers with a ` ```chart ` block so the console renders the dashboard. Writes are refused server-side; the tools answer "not configured" when the env vars are missing. Optional: `BIGQUERY_LOCATION`, `BIGQUERY_DATASET` (default dataset for lineage joins).

## Test

```bash
npm test            # catalog, routing, Skill Finder, analytics, tool schemas, and the live agent loop against a mocked Messages API
npm run typecheck
```

## Evals

Tests prove the code runs. Evals ask whether the answer was any good, and keep asking on every commit.

```bash
npm run eval                                        # offline: routing and tools real, prose simulated, needs no key
npm run eval -- --live                              # the same briefs against the model, for a release gate
npm run eval -- --brief coa-design-schedule-i       # one brief while you work on it
npm run eval -- --live --check                      # exit 1 if the gate rate falls or citations get worse
```

`evals/briefs.json` is the golden set: sixteen briefs across close and chart of accounts, credit and IFRS, value case,
and architecture. Each one names the failure it exists to catch, so a brief that catches nothing gets removed rather than
kept for its score. Add a brief only with the failure you have in mind.

A run is scored by `shared/eval.ts`, which calls the same `evidenceGates` the run is held to, so a score cannot drift
from the standard. Each run records its tier, words, sources, source types, citations, dangling or uncited citations,
tool calls and errors, the gates it failed, tokens spent and duration, to `evals/runs/<stamp>-<mode>.jsonl` (git-ignored)
together with the answer text, so a score can be recomputed without paying for the run again. Demo and live records are
kept apart and never compared: the demo scorecard proves the harness works, not that the answers do.
