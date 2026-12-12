/**
 * VOLT Agentic Console API.
 *
 *   GET  /api/catalog   agents, workflows, services, skills, intake, health
 *   GET  /api/agents/:id   one agent incl. its VOLT system prompt
 *   GET  /api/skills/:id   one skill's SKILL.md
 *   POST /api/run       Server-Sent Events stream of a run (see shared/events.ts)
 *   GET  /api/templates            uploaded templates
 *   POST /api/templates            upload a .docx/.dotx/.xlsx/.xltx/.pptx/.potx (raw body, X-File-Name header)
 *   GET  /api/templates/:id        formatting profile and guide
 *   GET  /api/templates/:id/original   the uploaded file
 *   DELETE /api/templates/:id
 *   POST /api/export               build a Word, PowerPoint or Excel download from a deliverable
 *   POST /api/optimize             rough request in, executive prompt out (the user confirms it before it runs)
 *   POST /api/tailor               question in, tailored form examples out (prompt optimizer v2 in the console)
 *   POST /api/diagrams             description in, validated diagram spec out
 *   POST /api/finance-model/chat   scenario turn: finance model + message (+ attached files) in, answer + validated model changes out
 *   POST /api/finance-model/taxonomy  client taxonomy (JSON, Excel or CSV) in, the finance model rebuilt on it out
 *   GET  /api/healthz
 *   GET  /api/ledger/review        VOLT Ledger review queue (people only; never a model tool)
 *   POST /api/ledger/review        record an engagement-lead or client decision
 *   POST /api/ledger/driver        enter a driver value (FTEs, transaction counts, RWA) for allocation
 *   GET  /api/ledger/coa           chart-of-accounts designs and their review state
 *   GET  /api/ledger/coa/export    CSV download of a design: ?design_id=coa:0001&what=chart|hierarchy|mapping|decisions
 *   GET  /api/gsib/summary         the GSIB registry's counts, stages, products and warnings
 *   GET  /api/gsib/products        the 26-product master
 *   GET  /api/gsib/stages          the 10 lifecycle stages
 *   GET  /api/gsib/products/:id/route   one product's lifecycle route: stations and their events
 *   GET  /api/gsib/events/:id/card      one event's station card: event, archetype, posting rule, GAAP diff
 *   GET  /api/gsib/fim             the finance information model: all 152 L1-L6 taxonomy nodes by domain
 *   GET  /api/gsib/fim/:id         one FIM node: treatment, references, key control, posting rule and its events
 *   GET  /api/gsib/pipeline        the latest published pipeline run (run id, checks, per-stage counts)
 *   GET  /lifecycle                the lifecycle explorer wireframe, hosted by the console
 *   GET  /pipeline-run.json        the published run snapshot beside /lifecycle (drives its health dots)
 *   GET  /api/gsib/search?q=       search events and FIM nodes by name, ids and references
 *
 * In production it also serves the built React app from dist/.
 */
// Must stay the first import: other modules read their settings from process.env when they load.
import "./env.js";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import express from "express";
import { SCENARIO_MAX_FILES, checkClientModel, scenarioTurn } from "./financeChat.js";
import { TaxonomyError, importTaxonomy } from "./financeTaxonomy.js";
import { z } from "zod";
import { optimizePrompt, tailorPrompt } from "./optimize.js";
import { loadCatalog, loadSkillBody, rankSkills } from "./catalog.js";
import { runConsoleTool, schemas, type ToolName } from "./tools.js";
import { benchmarks } from "./analytics.js";
import { fxRate, startFx } from "./fx.js";
import { ModelLedger, routingEnabled } from "./router.js";
import { availableProviders, ENGINES } from "./providers.js";
import { benchmarksRouter } from "./benchmarks.js";
import { MODEL, errorMessage, getSession, intakeFor, runLive, type Emit, type RunInput } from "./orchestrator.js";
import { runDemo } from "./demo.js";
import { commandPrompt, commandStatus, loadRudraCommands, matchCommand } from "./commands.js";
import { TemplateError, templateStore } from "./templates.js";
import { exportRouter } from "./export/route.js";
import { ORCHESTRATOR_LANE, type CatalogResponse, type RunMode, type VoltEvent } from "../shared/events.js";
import { MAX_TEMPLATE_BYTES } from "../shared/templates.js";
import { AttachmentError, extractAttachment, extractForLibrary, limitText } from "./attachments.js";
import { UploadsFullError, listUploads, originalPath, readUpload, removeUpload, saveUpload, updateUpload, uploadMeta } from "./uploads.js";
import { createProject, deleteChat, isProjectId, listChats, listProjects, restoreChat, saveChat, updateProject } from "./projects.js";
import { WEB_MAX_BYTES, WebSourceError, checkUrl, fetchPublic, htmlText, renderPage, renderingEnabled, shouldRender } from "./knowledge.js";
import { DEFAULT_PROJECT_ID, MEMORY_KINDS } from "../shared/projects.js";
import { ATTACH_MAX_BYTES, KB_MAX_BYTES, ATTACH_MAX_CHARS_FILE, ATTACH_MAX_CHARS_TOTAL, ATTACH_MAX_FILES } from "../shared/attachments.js";
import { runBudgetMs } from "./budget.js";
import { directAsk, quickAsk } from "./deliverable.js";
import { startHeartbeat } from "./sse.js";
import { assertSafeToListen, limitCostly, loginHandler, loginPostHandler, logoutHandler, rateLimit, requestUser, requireToken, sameOriginWrites, securityConfig } from "./security.js";
import { bootstrapUsers, hasAccounts } from "./accounts.js";
import { studioRouter } from "./studio.js";
import { mountDesignDocs } from "./designDocs.js";
import { financeRouter } from "./finance.js";
import { subledgerRouter } from "./subledger.js";
import { taxonomyRouter } from "./taxonomy.js";
import { processActivityRouter } from "./processActivity.js";
import { referenceArchitectureRouter } from "./referenceArchitecture.js";
import { productBooksRouter } from "./productBooks.js";
import { accessRouter } from "./access.js";
import { auditRouter } from "./audit.js";
import { costMeter, costRouter } from "./cost.js";
import { workflowRouter } from "./workflow.js";
import { agentRegistryRouter } from "./agentRegistry.js";
import { agentRunsRouter } from "./agentRuns.js";
import { evaluationsRouter } from "./agentEvals.js";
import { retrievalRouter } from "./retrieval.js";
import { closeCalendarRouter } from "./closeCalendar.js";
import { warehouseRouter } from "./warehouse.js";
import { experienceRouter } from "./experience.js";
import { productViewRouter } from "./productView.js";
import { processRouter } from "./processFlows.js";
import { workforceRouter } from "./workforce.js";
import { liveStationCard, startLiveRefresh } from "./liveView.js";
import { lineageFor } from "./lineage.js";
import { warehouseStatus } from "./warehouse.js";
import { adjustmentsRouter } from "./adjustments.js";
import { ledgerCoaExport, ledgerDataRequirementsExport, ledgerEnabled, ledgerPeople, ledgerReadTool } from "./ledger.js";
import { WIREFRAME_DIR, fimCatalogue, fimNode, gsibExplorer, pipelineSnapshot, productArchitecture, productRoute, registrySummary, searchRegistry, standardsRecord, stationCard } from "./gsibExplore.js";
import { breakRows, breakView } from "./breaks.js";
import { analyticsReport, type BookSeries } from "./quantAnalytics.js";
import { scopeSchema } from "../shared/scope.js";
import { MAX_PRIOR_ANSWER_CHARS, MAX_PRIOR_TURNS } from "../shared/followUp.js";

const catalog = loadCatalog();
const security = securityConfig();
assertSafeToListen(security);
if (security.authMode === "password") {
  // Names only in the log; the passwords stay in the environment and are stored hashed.
  const added = bootstrapUsers(process.env.VOLT_BOOTSTRAP_USERS);
  if (added.length) console.log(`[security] Added accounts: ${added.join(", ")}. Remove VOLT_BOOTSTRAP_USERS now that they exist.`);
  if (!hasAccounts()) console.warn("[security] VOLT_AUTH_MODE=password but no accounts exist. Run npm run add-user -- <name>, or set VOLT_BOOTSTRAP_USERS.");
}
if (security.authMode === "username") console.warn("[security] VOLT_AUTH_MODE=username: sign-in needs only a name, with no secret. Anyone who can reach this URL can use the Claude API key.");
const app = express();
app.disable("x-powered-by");
// Behind a reverse proxy (Render, Fly, nginx) set VOLT_TRUST_PROXY=1 so req.ip and req.secure come from X-Forwarded-*;
// without it every visitor shares the proxy's address and one rate-limit budget.
if (process.env.VOLT_TRUST_PROXY) app.set("trust proxy", Number(process.env.VOLT_TRUST_PROXY) || 1);

/** Live when any Claude credential source is configured; VOLT_MODE overrides. */
function detectMode(): RunMode {
  const forced = process.env.VOLT_MODE;
  if (forced === "live" || forced === "demo") return forced;
  const env = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_PROFILE", "ANTHROPIC_FEDERATION_RULE_ID"];
  if (env.some((k) => process.env[k])) return "live";
  // A credentials directory counts only when it holds something; an empty or stale folder stays in demo.
  const dir = path.join(os.homedir(), ".config", "anthropic");
  try {
    return fs.readdirSync(dir).length > 0 ? "live" : "demo";
  } catch {
    return "demo";
  }
}
const mode = detectMode();

// Access control comes first, ahead of every parser and route (including the model routes).
app.use(requireToken(security));
app.use(sameOriginWrites(security));
app.use(limitCostly(security.rateLimitPerMinute));
// Sign-in attempts are rate limited per client; the form posts here, the URL form still works.
const loginLimit = rateLimit(10);
app.get("/api/login", loginLimit, loginHandler(security));
app.post("/api/login", loginLimit, express.json({ limit: "2kb" }), loginPostHandler(security));
app.post("/api/logout", logoutHandler);
// Who is signed in (password or username mode), for the greeting and the sign-out button.
app.get("/api/me", (req, res) => void res.json({ username: requestUser(security, req) ?? null, auth: security.authMode }));

// The actor every scoped read resolves against, and the cost meter that watches what each route sends back.
app.use((req, res, next) => {
  const signedIn = requestUser(security, req);
  const claimed = typeof req.headers["x-volt-actor"] === "string" ? String(req.headers["x-volt-actor"]).trim() : "";
  res.locals.actor = signedIn ?? claimed;
  // Shared-token mode has no idea who the caller is, so an actor can be claimed and the screen
  // says so rather than presenting a claim as a session.
  res.locals.actorSource = signedIn ? "session" : claimed ? "claimed" : "none";
  next();
});
app.use("/api", costMeter());

// Downloads (Word, PowerPoint, Excel) carry images, so they get their own body limit ahead of the 1 MB JSON parser.
app.use("/api/export", exportRouter((id) => templateStore().get(id)));
// Saved chats get their own, larger limit (a chat keeps the files it made); see PUT /api/chats/:id.
const json1mb = express.json({ limit: "1mb" });
app.use((req, res, next) => (req.method === "PUT" && req.path.startsWith("/api/chats/") ? next() : json1mb(req, res, next)));

/** The deployed commit, from the host's build variables (Render, Vercel), so a deploy can be checked from the browser. */
const COMMIT = (process.env.RENDER_GIT_COMMIT ?? process.env.VERCEL_GIT_COMMIT_SHA ?? "unknown").slice(0, 7);

app.get("/api/healthz", (_req, res) => {
  res.json({ ok: true, mode, model: MODEL, routing: routingEnabled(), agents: catalog.agents.length, commit: COMMIT, runBudgetSeconds: runBudgetMs() / 1000 });
});

app.get("/api/catalog", (_req, res) => {
  const body: CatalogResponse = {
    source: catalog.source,
    mode,
    model: MODEL,
    routing: routingEnabled(),
    engines: availableProviders(),
    agents: catalog.agents.map(({ systemPrompt: _p, ...a }) => a),
    workflows: catalog.workflows,
    services: catalog.services,
    intake: catalog.intake,
    layerColors: catalog.layerColors,
    skills: catalog.skills.map(({ industry: _i, ...s }) => s),
    health: catalog.health,
    benchmarks: benchmarks().map(({ pcf: _p, ...b }) => b),
    fx: fxRate(),
  };
  res.json(body);
});

app.get("/api/agents/:id", (req, res) => {
  const agent = catalog.agentById.get(req.params.id);
  if (!agent) return void res.status(404).json({ error: "unknown agent" });
  res.json({
    ...agent,
    workflows: catalog.workflows.filter((w) => w.agents.includes(agent.id)).map((w) => w.id),
    services: catalog.services.filter((s) => s.agents.includes(agent.id)).map((s) => s.code),
  });
});

/** Skill Finder: ranked skill matches for a free-text task. */
app.get("/api/skills", (req, res) => {
  const q = String(req.query.q ?? "").slice(0, 500);
  res.json(
    rankSkills(catalog, q, 12).map(({ skill, score }) => ({
      ...skill,
      score,
      usedBy: catalog.agents.filter((a) => a.skills.includes(skill.id)).map((a) => a.id),
    })),
  );
});

/** Direct access to the deterministic analytics tools (same code the agents call). */
const DIRECT_TOOLS = new Set<ToolName>(["estimate_consulting_spend", "apqc_benchmark", "score_maturity", "appraise_investment", "build_value_case", "find_agents", "find_skills", "financial_analytics"]);
app.post("/api/tools/:name", async (req, res) => {
  const name = req.params.name as ToolName;
  if (!DIRECT_TOOLS.has(name)) return void res.status(404).json({ error: "unknown tool" });
  const parsed = schemas[name].safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: parsed.error.message });
  const r = await runConsoleTool(catalog, name as Exclude<ToolName, "consult_agent">, parsed.data);
  res.status(r.ok ? 200 : 400).json(r);
});

app.get("/api/skills/:id", (req, res) => {
  const meta = catalog.skillById.get(req.params.id);
  const body = loadSkillBody(req.params.id);
  if (!meta || !body) return void res.status(404).json({ error: "unknown skill" });
  res.json({ ...meta, body: body.body, truncated: body.truncated });
});

app.get("/api/workflows/:id/intake", (req, res) => {
  if (!catalog.workflowById.has(req.params.id)) return void res.status(404).json({ error: "unknown workflow" });
  res.json(intakeFor(catalog, req.params.id));
});

// ── Templates ────────────────────────────────────────────────────────────────

const templates = templateStore();

// Reads an attached file to plain text. The text comes back to the browser and travels with the run request.
app.post("/api/attachments/extract", express.raw({ type: () => true, limit: ATTACH_MAX_BYTES }), async (req, res) => {
  const data = Buffer.isBuffer(req.body) ? new Uint8Array(req.body) : new Uint8Array(0);
  if (data.length === 0) return void res.status(400).json({ error: "Send the file as the request body.", code: "empty" });
  let name = req.get("x-file-name") ?? "attachment";
  try {
    name = decodeURIComponent(name);
  } catch {
    /* keep the raw header */
  }
  try {
    res.json(await extractAttachment(name, data));
  } catch (err) {
    if (err instanceof AttachmentError) return void res.status(err.code === "unsupported_type" ? 415 : 422).json({ error: err.message, code: err.code });
    console.error("Attachment extraction failed", err);
    res.status(500).json({ error: "That file could not be read.", code: "unreadable" });
  }
});

// ── Uploads library ──────────────────────────────────────────────────────────
// Every attached file is kept (original + extracted text) so any later chat can use it again as a source.

/** A knowledge-base document is kept whole up to this length; a chat gets the first ATTACH_MAX_CHARS_FILE of it. */
const KB_MAX_CHARS = 2_000_000;
const projectParam = (v: unknown) => (isProjectId(v) ? v : DEFAULT_PROJECT_ID);

// A file attached in a chat (4 MB, chat file types) or added on the Knowledge base page (X-Knowledge-Base: 1): any type up to
// KB_MAX_FILE_MB. Zips are read in memory; audio, video and other types are kept with a label (no transcription on this host).
app.post("/api/uploads", express.raw({ type: () => true, limit: KB_MAX_BYTES }), async (req, res) => {
  const data = Buffer.isBuffer(req.body) ? new Uint8Array(req.body) : new Uint8Array(0);
  if (data.length === 0) return void res.status(400).json({ error: "Send the file as the request body.", code: "empty" });
  let name = req.get("x-file-name") ?? "attachment";
  try {
    name = decodeURIComponent(name);
  } catch {
    /* keep the raw header */
  }
  try {
    const library = req.get("x-knowledge-base") === "1";
    if (!library && data.length > WEB_MAX_BYTES) return void res.status(413).json({ error: "That upload or request is larger than this endpoint allows." });
    const extracted = library ? await extractForLibrary(name, data, KB_MAX_CHARS) : await extractAttachment(name, data, KB_MAX_CHARS);
    let folder: string | undefined;
    try {
      folder = decodeURIComponent(req.get("x-folder") ?? "") || undefined;
    } catch {
      /* no folder */
    }
    const meta = saveUpload(extracted, data, { projectId: projectParam(req.get("x-project-id")), folder });
    res.json({ ...limitText(extracted.name, extracted.text), id: meta.id, ...(meta.note ? { note: meta.note } : {}) });
  } catch (err) {
    if (err instanceof AttachmentError) return void res.status(err.code === "unsupported_type" ? 415 : 422).json({ error: err.message, code: err.code });
    if (err instanceof UploadsFullError) return void res.status(507).json({ error: err.message, code: "full" });
    console.error("Upload failed", err);
    res.status(500).json({ error: "That file could not be read.", code: "unreadable" });
  }
});

// A web page or PDF added to a project's knowledge base by URL: read to text and kept like an upload. "Refresh" reads it again.
class UrlSourceError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

async function readUrlSource(url: string): Promise<{ extracted: Awaited<ReturnType<typeof extractAttachment>>; bytes: Uint8Array; url: string }> {
  // A site that refuses the plain fetch gets one rendered try when ScrapeGraph is set up (see renderPage).
  const got = await fetchPublic(url).catch(async (err) => {
    if (!shouldRender(err)) throw err;
    const page = await renderPage(url);
    return { bytes: new TextEncoder().encode(page.text), type: "text/markdown", url: checkUrl(url).toString(), page };
  });
  const host = new URL(got.url).hostname;
  let extracted;
  if ("page" in got) {
    extracted = { ...limitText("", got.page.text, KB_MAX_CHARS), name: `${(got.page.title || got.url).slice(0, 150)} (${host})` };
  } else if (got.type.includes("pdf") || /\.pdf$/i.test(new URL(got.url).pathname)) {
    const file = decodeURIComponent(new URL(got.url).pathname.split("/").pop() || "page").replace(/\.pdf$/i, "");
    extracted = { ...(await extractAttachment(`${file}.pdf`, got.bytes, KB_MAX_CHARS)), name: `${file} (${host})` };
  } else if (/text\/html|xhtml/.test(got.type) || !got.type) {
    let page = htmlText(new TextDecoder("utf-8").decode(got.bytes), got.url);
    // A page built by JavaScript has no text in its HTML: render it when ScrapeGraph is set up.
    if (page.text.length < 40 && renderingEnabled()) page = await renderPage(got.url);
    if (page.text.length < 40) throw new UrlSourceError(422, "No readable text was found on that page (it may need a browser to render).");
    extracted = { ...limitText("", page.text, KB_MAX_CHARS), name: `${(page.title || got.url).slice(0, 150)} (${host})` };
  } else if (/text\/plain|text\/csv|json/.test(got.type)) {
    extracted = { ...limitText("", new TextDecoder("utf-8").decode(got.bytes).trim(), KB_MAX_CHARS), name: `${got.url.slice(0, 150)}` };
  } else throw new UrlSourceError(415, `That link returns ${got.type.split(";")[0]}, which VOLT cannot read. Add web pages, PDFs or text.`);
  return { extracted, bytes: got.bytes, url: got.url };
}

function urlSourceFailed(res: express.Response, err: unknown) {
  if (err instanceof UrlSourceError) return void res.status(err.status).json({ error: err.message });
  if (err instanceof UploadsFullError) return void res.status(507).json({ error: err.message });
  if (err instanceof WebSourceError || err instanceof AttachmentError) return void res.status(422).json({ error: err.message });
  console.error("URL source failed", err);
  res.status(500).json({ error: "That page could not be read." });
}

app.post("/api/uploads/url", express.json({ limit: "8kb" }), async (req, res) => {
  const body = z.object({ url: z.string().min(4).max(2000), projectId: z.string().optional() }).safeParse(req.body);
  if (!body.success) return void res.status(400).json({ error: "Send a URL." });
  try {
    const got = await readUrlSource(body.data.url);
    res.json(saveUpload(got.extracted, got.bytes, { projectId: projectParam(body.data.projectId), url: got.url }));
  } catch (err) {
    urlSourceFailed(res, err);
  }
});

// Reads a web source again through the same guards. The old copy stays if the read fails.
app.post("/api/uploads/:id/refresh", async (req, res) => {
  const meta = uploadMeta(req.params.id);
  if (!meta?.url) return void res.status(404).json({ error: "That web source is no longer in the knowledge base." });
  try {
    const got = await readUrlSource(meta.url);
    res.json(saveUpload(got.extracted, got.bytes, { projectId: meta.projectId, url: got.url, keep: meta }));
  } catch (err) {
    urlSourceFailed(res, err);
  }
});

// With a project: its knowledge base (own files plus those shared with all projects), active or with archived=1 archived.
app.get("/api/uploads", (req, res) => {
  res.json(listUploads(typeof req.query.projectId === "string" ? projectParam(req.query.projectId) : undefined, { archived: req.query.archived === "1" }));
});

// Folder, "use in all projects" and archive or restore.
app.patch("/api/uploads/:id", express.json({ limit: "2kb" }), (req, res) => {
  const body = z.object({ folder: z.string().max(200).nullable().optional(), allProjects: z.boolean().optional(), archived: z.boolean().optional() }).strict().safeParse(req.body);
  if (!body.success) return void res.status(400).json({ error: "Send folder, allProjects or archived." });
  const meta = updateUpload(req.params.id, body.data);
  if (!meta) return void res.status(404).json({ error: "unknown upload" });
  res.json(meta);
});

app.get("/api/uploads/:id", (req, res) => {
  const got = readUpload(req.params.id);
  if (!got) return void res.status(404).json({ error: "unknown upload" });
  // A long knowledge-base document goes into a chat cut to the chat limit; the agents search the rest.
  res.json({ ...got.meta, ...limitText(got.meta.name, got.text) });
});

app.get("/api/uploads/:id/file", (req, res) => {
  const file = originalPath(req.params.id);
  const meta = listUploads().find((m) => m.id === req.params.id);
  if (!file || !meta) return void res.status(404).json({ error: "unknown upload" });
  res.download(file, meta.url ? `${meta.name.replace(/[^\w .()-]/g, "_")}.html` : meta.name);
});

app.delete("/api/uploads/:id", (req, res) => {
  if (!removeUpload(req.params.id)) return void res.status(404).json({ error: "unknown upload" });
  res.status(204).end();
});

// ── Projects, memory and saved chats ─────────────────────────────────────────
// Kept on the data disk. A chat untouched for VOLT_ARCHIVE_DAYS (30) is archived, never deleted automatically.

const MemoryBody = z.array(z.object({ id: z.string().max(40).optional(), kind: z.enum(MEMORY_KINDS), text: z.string().max(600) })).max(100);

app.get("/api/projects", (_req, res) => {
  res.json(listProjects());
});

app.post("/api/projects", express.json({ limit: "4kb" }), (req, res) => {
  const body = z.object({ name: z.string().min(1).max(80) }).safeParse(req.body);
  if (!body.success) return void res.status(400).json({ error: "Give the project a name." });
  res.json(createProject(body.data.name));
});

app.patch("/api/projects/:id", express.json({ limit: "64kb" }), (req, res) => {
  const body = z.object({ name: z.string().max(80).optional(), memory: MemoryBody.optional() }).safeParse(req.body);
  if (!body.success) return void res.status(400).json({ error: body.error.message });
  const p = updateProject(req.params.id, body.data);
  if (!p) return void res.status(404).json({ error: "unknown project" });
  res.json(p);
});

app.get("/api/chats", (req, res) => {
  res.json(listChats(projectParam(req.query.projectId), req.query.archived === "1"));
});

app.put("/api/chats/:id", express.json({ limit: "4mb" }), (req, res) => {
  const body = z.object({ projectId: z.string(), run: z.looseObject({ id: z.string(), startedAt: z.number().optional() }) }).safeParse(req.body);
  if (!body.success || body.data.run.id !== req.params.id || !isProjectId(body.data.projectId)) return void res.status(400).json({ error: "invalid chat" });
  try {
    saveChat(body.data.projectId, body.data.run);
    res.status(204).end();
  } catch {
    res.status(400).json({ error: "invalid chat" });
  }
});

app.post("/api/chats/:id/restore", (req, res) => {
  if (!restoreChat(req.params.id)) return void res.status(404).json({ error: "unknown chat" });
  res.status(204).end();
});

app.delete("/api/chats/:id", (req, res) => {
  if (!deleteChat(req.params.id)) return void res.status(404).json({ error: "unknown chat" });
  res.status(204).end();
});

app.use("/api/studio", studioRouter());
// Finance Studio: the Databricks finance model as a read-only snapshot (coverage, lineage, FX, close, GAAP).
app.use("/api/finance", subledgerRouter());
app.use("/api/taxonomy", taxonomyRouter());
app.use("/api/process-activity", processActivityRouter());
app.use("/api/gsib", referenceArchitectureRouter());
app.use("/api/gsib", productBooksRouter());
// The whole Product screen in one read: per-product series beside their portfolio totals.
app.use("/api/gsib", productViewRouter());
app.use("/api/process", processRouter());
// Operating model view: finance headcount and activities from Databricks, demo sample until the tables exist.
app.use("/api/workforce", workforceRouter());

// Keep the warehouse reads warm, so the first reader after a quiet spell does not wait on a cold
// serverless warehouse. Only when a warehouse is configured; otherwise there is nothing to warm.
if (warehouseStatus().configured) startLiveRefresh();
app.use("/api/access", accessRouter());
app.use("/api/audit", auditRouter());
app.use("/api/usage", costRouter());
app.use("/api/workflow", express.json({ limit: "4kb" }), workflowRouter());
// The agent catalogue as a model risk register, and the runs that actually executed.
// /api/agents/:id already serves the prompt catalogue, so the register and its runs live under their
// own prefix rather than shadowing it.
app.use("/api/model-risk", express.json({ limit: "4kb" }), agentRegistryRouter(), evaluationsRouter(), agentRunsRouter());
// A lexical index over the standards and method text the repository already holds.
app.use("/api/retrieval", retrievalRouter());
// The close calendar: the rule's proposal until a controller configures its own, with the
// constraints enforced on the server rather than described on the screen.
app.use("/api/close", express.json({ limit: "16kb" }), closeCalendarRouter());
// The Databricks seam: live statements when the three environment variables are set, and a stated
// snapshot when they are not.
app.use("/api/warehouse", express.json({ limit: "16kb" }), warehouseRouter());
// Where each role lands, and the product measures a business partner reads.
app.use("/api/experience", experienceRouter());
app.use("/api/finance", financeRouter());
// Adjustments: people-only. The model is never offered these; the service owns the write.
app.use("/api/adjustments", adjustmentsRouter((req) => requestUser(security, req)));
// Market benchmarks for the Solution Architect screen (live web search when a Mistral key is set).
app.use("/api/benchmarks", benchmarksRouter());

// ── VOLT Ledger review (people only) ─────────────────────────────────────────
// Decisions and driver values are made by people here, never by the model. In username mode the signed-in name is
// recorded; with the shared access token the reviewer is VOLT_REVIEWER_NAME (one reviewer for now, A25).
const reviewer = (req: express.Request) => requestUser(security, req) ?? process.env.VOLT_REVIEWER_NAME?.trim() ?? "engagement-lead";
const LedgerDecision = z.object({
  item_id: z.string().regex(/^R[0-9]{6}$/),
  stage: z.enum(["engagement_lead", "client"]),
  decision: z.enum(["approve", "reject", "amend"]),
  note: z.string().max(2000).default(""),
});
const LedgerDriver = z.object({
  key: z.enum(["fte", "transaction_count", "rwa"]),
  period: z.string().regex(/^[0-9]{4}-(0[1-9]|1[0-2])$/),
  dimensions: z.record(z.string().max(40), z.string().max(60)),
  value: z.string().regex(/^[0-9]+(\.[0-9]+)?$/),
  unit: z.string().max(20).default(""),
  note: z.string().max(500).default(""),
});

app.get("/api/ledger/review", async (req, res) => {
  if (!ledgerEnabled()) return void res.json({ enabled: false, items: [] });
  const r = await ledgerPeople("GET", "review_items", reviewer(req));
  const body = r.json as { data?: unknown };
  res.status(r.status === 200 ? 200 : r.status).json(r.status === 200 ? { enabled: true, reviewer: reviewer(req), items: body.data ?? [] } : r.json);
});

app.post("/api/ledger/review", async (req, res) => {
  const parsed = LedgerDecision.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: parsed.error.message });
  const r = await ledgerPeople("POST", "review_decision", reviewer(req), parsed.data);
  res.status(r.status).json(r.json);
});

app.post("/api/ledger/driver", async (req, res) => {
  const parsed = LedgerDriver.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: parsed.error.message });
  const r = await ledgerPeople("POST", "driver_value", reviewer(req), { ...parsed.data, kind: "driver", unit: parsed.data.unit || parsed.data.key.toUpperCase() });
  res.status(r.status).json(r.json);
});

app.get("/api/ledger/coa", async (req, res) => {
  if (!ledgerEnabled()) return void res.json({ enabled: false, designs: [] });
  const r = await ledgerPeople("GET", "coa_designs", reviewer(req));
  res.status(r.status).json(r.status === 200 ? { enabled: true, designs: (r.json as { data?: unknown }).data ?? [] } : r.json);
});

const CoaExport = z.object({ design_id: z.string().regex(/^coa:[0-9]{4}$/), what: z.enum(["chart", "hierarchy", "mapping", "decisions"]) });

app.get("/api/ledger/coa/export", async (req, res) => {
  const parsed = CoaExport.safeParse(req.query);
  if (!parsed.success) return void res.status(400).json({ error: parsed.error.message });
  const r = await ledgerCoaExport(parsed.data.design_id, parsed.data.what, reviewer(req));
  if (r.status !== 200) return void res.status(r.status).json({ error: r.text });
  res.setHeader("content-type", "text/csv; charset=utf-8");
  res.setHeader("content-disposition", `attachment; filename="${parsed.data.design_id.replace(":", "-")}-${parsed.data.what}.csv"`);
  res.send(r.text);
});

const RegisterExport = z.object({ design_id: z.string().regex(/^coa:[0-9]{4}$/).optional() });

// The Solution Architect screen: one read that bundles the lifecycle view, the KPI catalog and the
// target architecture from the ledger's read-only showcase tools. Figures come from the loaded model.
// `products` is a comma-separated list: each selected product's lifecycle is fetched in parallel.
app.get("/api/ledger/solution", async (req, res) => {
  if (!ledgerEnabled()) return void res.json({ enabled: false });
  const products = String(req.query.products ?? req.query.product ?? "MRTG").split(",")
    .map((p) => p.trim().toUpperCase().slice(0, 40)).filter(Boolean).slice(0, 6);
  const contract = req.query.contract ? String(req.query.contract).slice(0, 60) : undefined;
  const [lives, kpis, arch] = await Promise.all([
    Promise.all(products.map((p) => ledgerReadTool("solution_lifecycle", { product: p, ...(contract ? { contract } : {}) }))),
    ledgerReadTool("kpi_catalog", {}),
    ledgerReadTool("solution_architecture", {}),
  ]);
  const lifecycles: Record<string, unknown> = {};
  const errors: Record<string, string> = {};
  lives.forEach((life, i) => {
    if (life.status === 200) lifecycles[products[i]] = (life.json as { data?: unknown }).data ?? null;
    else errors[products[i]] = ((life.json as { error?: string }).error) ?? "the lifecycle view failed to load";
  });
  res.json({
    enabled: true,
    lifecycles,
    ...(Object.keys(errors).length ? { errors } : {}),
    kpis: (kpis.json as { data?: unknown }).data ?? [],
    architecture: (arch.json as { data?: unknown }).data ?? { flow: [], zones: [], wiring: [] },
  });
});

// The product picker's source: every product segment present in the loaded model.
app.get("/api/ledger/products", async (_req, res) => {
  if (!ledgerEnabled()) return void res.json({ enabled: false, products: [] });
  const r = await ledgerReadTool("list_products", {});
  if (r.status !== 200) return void res.status(r.status).json({ enabled: true, error: (r.json as { error?: string }).error ?? "the product list failed to load" });
  res.json({ enabled: true, products: (r.json as { data?: unknown }).data ?? [] });
});

// The full source schema of the loaded model: FSDM tables, columns, keys and row counts.
app.get("/api/ledger/schema", async (_req, res) => {
  if (!ledgerEnabled()) return void res.json({ enabled: false, tables: [] });
  const r = await ledgerReadTool("model_schema", {});
  if (r.status !== 200) return void res.status(r.status).json({ enabled: true, error: (r.json as { error?: string }).error ?? "the schema failed to load" });
  res.json({ enabled: true, ...(r.json as { data?: unknown }).data as object });
});

// Drill into one dataset of the loaded model: schema facts plus a sample of real rows.
app.get("/api/ledger/dataset", async (req, res) => {
  const table = String(req.query.table ?? "").trim();
  if (!table) return void res.status(400).json({ enabled: true, error: "name the table to preview" });
  if (!/^[\w]+$/.test(table)) return void res.status(400).json({ enabled: true, error: "invalid table name" });
  if (!ledgerEnabled()) return void res.json({ enabled: false });
  const limit = Number(req.query.limit ?? 20);
  const r = await ledgerReadTool("dataset_preview", { table, limit: Number.isFinite(limit) ? limit : 20 });
  if (r.status !== 200) return void res.status(r.status).json({ enabled: true, error: (r.json as { error?: string }).error ?? "the dataset failed to load" });
  res.json({ enabled: true, ...(r.json as { data?: unknown }).data as object });
});

// The Financial Analytics screen: monthly carrying balances per product book from the demo
// data set, with the deterministic performance, risk, mix and correlation metrics over them.
// `?currency=CAD` restates the amounts at the live Bank of Canada rate; USD (the default)
// shows the books' originating currency. Ratios are conversion-invariant, so only the
// amounts move; the fx metadata travels with the response for the source line.
app.get("/api/ledger/analytics", async (req, res) => {
  if (!ledgerEnabled()) return void res.json({ enabled: false });
  const currency = req.query.currency === "CAD" ? "CAD" : "USD";
  const r = await ledgerReadTool("analytics_series", {});
  if (r.status !== 200) return void res.status(r.status).json({ enabled: true, error: (r.json as { error?: string }).error ?? "the analytics series failed to load" });
  const data = (r.json as { data?: { ledger?: string; currency?: string; periods?: string[]; series?: { product: string; balances_minor: string[] }[] } }).data;
  const periods = data?.periods ?? [];
  const series: BookSeries[] = (data?.series ?? []).map((s) => ({ product: s.product, balances: (s.balances_minor ?? []).map(Number) }));
  const fx = fxRate();
  const rate = currency === "CAD" ? fx.cadPerUsd : 1;
  const restated = currency === "CAD" ? series.map((s) => ({ ...s, balances: s.balances.map((v) => Math.round(v * rate)) })) : series;
  res.json({
    enabled: true,
    ledger: data?.ledger ?? "IFRS",
    currency,
    originatingCurrency: data?.currency ?? "USD",
    fx: currency === "CAD" ? { rate: fx.cadPerUsd, date: fx.date, source: fx.source } : undefined,
    ...analyticsReport(restated, periods),
  });
});

app.get("/api/ledger/data-requirements/export", async (req, res) => {
  const parsed = RegisterExport.safeParse(req.query);
  if (!parsed.success) return void res.status(400).json({ error: parsed.error.message });
  const r = await ledgerDataRequirementsExport(parsed.data.design_id, reviewer(req));
  if (r.status !== 200) return void res.status(r.status).json({ error: r.text });
  res.setHeader("content-type", "text/csv; charset=utf-8");
  res.setHeader("content-disposition", `attachment; filename="${(parsed.data.design_id ?? "reference-chart").replace(":", "-")}-data-requirements.csv"`);
  res.send(r.text);
});

// The GSIB registry (master workbook, mirrored in Unity Catalog as finance_lab.registry): the
// product-lifecycle accounting reference behind the lifecycle explorer. Read-only; every count
// comes from the loaded CSVs, never from prose.
app.get("/api/gsib/summary", (_req, res) => {
  res.json(registrySummary(gsibExplorer()));
});

app.get("/api/gsib/products", (_req, res) => {
  res.json({ products: gsibExplorer().products });
});

app.get("/api/gsib/stages", (_req, res) => {
  res.json({ stages: gsibExplorer().stages });
});

app.get("/api/gsib/products/:id/route", (req, res) => {
  const route = productRoute(gsibExplorer(), String(req.params.id).toUpperCase());
  if (!route) return void res.status(404).json({ error: `no product ${req.params.id} in the registry` });
  res.json(route);
});

// The product's banking reference architecture as five bands of chips, each chip carrying the
// events that produced it so the orchestration below it can be filtered without a second read.
app.get("/api/gsib/products/:id/architecture", (req, res) => {
  const arch = productArchitecture(gsibExplorer(), String(req.params.id).toUpperCase());
  if (!arch) return void res.status(404).json({ error: `no product ${req.params.id} in the registry` });
  res.json(arch);
});

/* Lineage for one event: the declared keys and the recorded column edges, side by side and told
   apart, so a diagram never claims a write that was never recorded. */
app.get("/api/gsib/lineage/event/:id", async (req, res) => {
  try {
    const graph = await lineageFor(String(req.params.id));
    // `error` is a field on the success shape too, so the status code is the discriminator here.
    if ("status" in graph) {
      res.status(graph.status).json({ error: graph.error });
      return;
    }
    res.json(graph);
  } catch (failure) {
    res.status(502).json({ error: `the warehouse read failed: ${(failure as Error).message}` });
  }
});

/* The reconciliation-break inventory: what is open, by close day and by age, the break rate each
   process carries over eight quarters, and the breaks behind any one figure. A missing table is a
   stated absence with the notebook that builds it, never a chart of zeros. */
app.get("/api/gsib/breaks", async (_req, res) => {
  try {
    res.json(await breakView());
  } catch (failure) {
    res.status(502).json({ error: `the break inventory read failed: ${(failure as Error).message}` });
  }
});

app.get("/api/gsib/breaks/rows", async (req, res) => {
  try {
    const rows = await breakRows({
      tower: typeof req.query.tower === "string" ? req.query.tower : undefined,
      closeDay: typeof req.query.closeDay === "string" ? req.query.closeDay : undefined,
      bucket: typeof req.query.bucket === "string" ? req.query.bucket : undefined,
      quarter: typeof req.query.quarter === "string" ? req.query.quarter : undefined,
    });
    res.json(rows);
  } catch (failure) {
    res.status(502).json({ error: `the break read failed: ${(failure as Error).message}` });
  }
});

/* The evidence card, read from the warehouse: the catalogue row, its posting rule and its
   divergence. This is the proof surface, so it must come from the same tables as the screen. */
app.get("/api/gsib/events/:id/card", async (req, res) => {
  try {
    const card = await liveStationCard(String(req.params.id));
    if ("error" in card) return void res.status(card.status).json({ error: card.error });
    res.json(card);
  } catch (failure) {
    res.status(502).json({ error: `the warehouse read failed: ${(failure as Error).message}` });
  }
});

/* The standards basis, read from the registry: the FIM's reference column and the IFRS-vs-US-GAAP
   difference table. The screen links here instead of out to a setter, so a reference opens the
   lines and divergences this book actually carries. */
app.get("/api/gsib/standards/:code", (req, res) => {
  const code = decodeURIComponent(String(req.params.code));
  const record = standardsRecord(gsibExplorer(), code);
  if (!record) return void res.status(404).json({ error: `the registry cites no line or divergence for ${code}` });
  res.json(record);
});

app.get("/api/gsib/fim", (_req, res) => {
  res.json(fimCatalogue(gsibExplorer()));
});

app.get("/api/gsib/fim/:id", (req, res) => {
  const node = fimNode(gsibExplorer(), String(req.params.id).toUpperCase());
  if (!node) return void res.status(404).json({ error: `no FIM node ${req.params.id} in the registry` });
  res.json(node);
});

app.get("/api/gsib/pipeline", (_req, res) => {
  const run = pipelineSnapshot();
  if (!run) return void res.status(404).json({ error: "no published pipeline run yet - run: python databricks/20_run_pipeline.py" });
  res.json(run);
});

/* The GSIB lifecycle explorer, the pipeline's published wireframe deliverable.
   /lifecycle serves the built HTML; /pipeline-run.json sits beside it so the
   page's relative fetch picks up the published run (freshness + per-stage
   health dots) with no token and no manual Unity Catalog connection. */
app.get("/lifecycle", (_req, res) => {
  const file = path.join(WIREFRAME_DIR, "lifecycle-metro-map.html");
  if (!fs.existsSync(file)) return void res.status(404).send("Lifecycle explorer not built yet - run: python databricks/wireframes/build_wireframe_data.py");
  // dotfiles: the repo can live under a dotted folder (for example ~/.vibe/worktrees), which send would otherwise refuse.
  res.sendFile(file, { dotfiles: "allow" });
});

app.get("/pipeline-run.json", (_req, res) => {
  const file = path.join(WIREFRAME_DIR, "pipeline-run.json");
  if (!fs.existsSync(file)) return void res.status(404).json({ error: "no published pipeline run yet - run: python databricks/20_run_pipeline.py" });
  res.sendFile(file, { dotfiles: "allow" });
});

app.get("/api/gsib/search", (req, res) => {
  const q = String(req.query.q ?? "").slice(0, 120);
  res.json({ q, hits: searchRegistry(gsibExplorer(), q) });
});


app.get("/api/templates", (_req, res) => {
  res.json(templates.list());
});

app.post("/api/templates", express.raw({ type: () => true, limit: MAX_TEMPLATE_BYTES }), (req, res) => {
  const data = Buffer.isBuffer(req.body) ? new Uint8Array(req.body) : new Uint8Array(0);
  if (data.length === 0) return void res.status(400).json({ error: "Send the template file as the request body.", code: "invalid_file" });
  const header = (name: string) => {
    const v = req.get(name);
    try {
      return v ? decodeURIComponent(v) : undefined;
    } catch {
      return v;
    }
  };
  try {
    const profile = templates.save(data, header("x-file-name") ?? "template", header("x-template-name"));
    res.status(201).json(profile);
  } catch (err) {
    if (err instanceof TemplateError) {
      const status = err.code === "too_large" ? 413 : err.code === "unsupported_type" ? 415 : 400;
      return void res.status(status).json({ error: err.message, code: err.code });
    }
    console.error("Template extraction failed", err);
    res.status(500).json({ error: "The template could not be read.", code: "invalid_file" });
  }
});

app.get("/api/templates/:id", (req, res) => {
  const t = templates.get(req.params.id);
  if (!t) return void res.status(404).json({ error: "unknown template" });
  res.json(t);
});

app.get("/api/templates/:id/original", (req, res) => {
  const t = templates.get(req.params.id);
  const file = templates.originalPath(req.params.id);
  if (!t || !file) return void res.status(404).json({ error: "unknown template" });
  res.download(file, t.fileName);
});

app.delete("/api/templates/:id", (req, res) => {
  if (!templates.remove(req.params.id)) return void res.status(404).json({ error: "unknown template" });
  res.status(204).end();
});

// ── Runs ─────────────────────────────────────────────────────────────────────

const RunBody = z.object({
  sessionId: z.string().max(100).optional(),
  prompt: z.string().min(1).max(20000),
  workflowId: z.string().optional(),
  intake: z.record(z.string(), z.string()).optional(),
  agentId: z.string().optional(),
  demo: z.boolean().optional(),
  opus: z.boolean().optional(),
  review: z.boolean().optional(),
  knowledge: z.boolean().optional(),
  web: z.boolean().optional(),
  engine: z.enum(ENGINES).optional(),
  templateId: z.string().max(32).optional(),
  scope: scopeSchema.optional(),
  projectId: z.string().regex(/^(general|[0-9a-f-]{36})$/).optional(),
  industry: z.literal("banking").optional(),
  attachments: z
    .array(z.object({ name: z.string().max(200), text: z.string().max(ATTACH_MAX_CHARS_FILE + 200), uploadId: z.string().regex(/^[0-9a-f-]{36}$/).optional() }))
    .max(ATTACH_MAX_FILES)
    .refine((a) => a.reduce((n, f) => n + f.text.length, 0) <= ATTACH_MAX_CHARS_TOTAL, "The attached files are too long in total.")
    .optional(),
  history: z
    .array(z.object({
      prompt: z.string().max(20000),
      answer: z.string().max(MAX_PRIOR_ANSWER_CHARS).optional(),
      attachments: z.array(z.object({ name: z.string().max(200), uploadId: z.string().regex(/^[0-9a-f-]{36}$/).optional() })).max(ATTACH_MAX_FILES).optional(),
    }))
    .max(MAX_PRIOR_TURNS)
    .optional(),
});

app.post("/api/finance-model/chat", express.json({ limit: "1mb" }), async (req, res) => {
  const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
  if (message.length < 3 || message.length > 4000) return void res.status(400).json({ error: "Describe the scenario in up to 4,000 characters." });
  const model = checkClientModel(req.body?.model);
  if (!model) return void res.status(400).json({ error: "The finance model is not valid. Reset the views and try again." });
  const history = (Array.isArray(req.body?.history) ? req.body.history : [])
    .filter((t: { role?: unknown; text?: unknown }) => (t?.role === "user" || t?.role === "assistant") && typeof t.text === "string")
    .slice(-8);
  const controller = new AbortController();
  res.on("close", () => controller.abort());
  try {
    const attachments = (Array.isArray(req.body?.attachments) ? req.body.attachments : [])
      .filter((f: { name?: unknown; text?: unknown }) => typeof f?.name === "string" && typeof f.text === "string" && f.name.trim() && f.text.trim())
      .slice(0, SCENARIO_MAX_FILES);
    res.json(await scenarioTurn(model, history, message, mode === "live", controller.signal, undefined, attachments));
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : "The scenario assistant could not answer." });
  }
});

// A client taxonomy file (base64, up to 3 MB) replaces the illustrative one; the model comes back rebuilt and validated.
app.post("/api/finance-model/taxonomy", express.json({ limit: "6mb" }), async (req, res) => {
  const model = checkClientModel(req.body?.model);
  if (!model) return void res.status(400).json({ error: "The finance model is not valid. Reset the views and try again." });
  const name = typeof req.body?.name === "string" ? req.body.name : "";
  const data = typeof req.body?.data === "string" ? Buffer.from(req.body.data, "base64") : Buffer.alloc(0);
  if (!name || data.length === 0) return void res.status(400).json({ error: "Choose a taxonomy file (.json, .xlsx or .csv)." });
  if (data.length > 3 * 1024 * 1024) return void res.status(413).json({ error: "That taxonomy file is over 3 MB." });
  try {
    res.json(await importTaxonomy(model, name, new Uint8Array(data)));
  } catch (err) {
    if (err instanceof TaxonomyError) return void res.status(422).json({ error: err.message });
    console.error("Taxonomy import failed", err);
    res.status(500).json({ error: "That taxonomy file could not be read." });
  }
});

app.post("/api/optimize", express.json({ limit: "16kb" }), async (req, res) => {
  const prompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";
  if (!prompt) return void res.status(400).json({ error: "Nothing to optimize." });
  if (prompt.length > 20000) return void res.status(400).json({ error: "Request exceeds 20,000 characters." });
  const workflow = req.body.workflowId === undefined ? undefined : catalog.workflowById.get(req.body.workflowId);
  if (req.body.workflowId !== undefined && !workflow) return void res.status(400).json({ error: "Unknown workflow." });
  if (mode !== "live") return void res.json({ optimized: null, demo: true });
  const controller = new AbortController();
  res.on("close", () => controller.abort());
  try {
    res.json({ optimized: await optimizePrompt(prompt, controller.signal, undefined,
      workflow ? { name: workflow.name, topics: intakeFor(catalog, workflow.id).map((q) => q.question) } : undefined) });
  } catch {
    res.json({ optimized: null });
  }
});

app.post("/api/tailor", express.json({ limit: "32kb" }), async (req, res) => {
  const prompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";
  if (!prompt) return void res.status(400).json({ error: "Nothing to tailor." });
  if (prompt.length > 20000) return void res.status(400).json({ error: "Request exceeds 20,000 characters." });
  if (mode !== "live") return void res.json({ tailored: null, demo: true });
  const controller = new AbortController();
  res.on("close", () => controller.abort());
  try {
    res.json({ tailored: await tailorPrompt(prompt, controller.signal) });
  } catch {
    res.json({ tailored: null });
  }
});

app.post("/api/run", async (req, res) => {
  const parsed = RunBody.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: parsed.error.message });
  const template = parsed.data.templateId ? templates.get(parsed.data.templateId) : undefined;
  if (parsed.data.templateId && !template) return void res.status(400).json({ error: "unknown template" });
  const body: RunInput = { ...parsed.data, template: template ? { id: template.id, name: template.name, guide: template.guide } : undefined };

  // `/volt:run-<workflow>`, `/volt run-<workflow>` or `/run-<workflow>` launches that workflow, as the
  // plugin command does in Claude Code. Any other `/volt [x]` input gets a one-shot answer listing what
  // /volt can do, instead of falling through to Rudra's "not a Rudra command" dead end.
  const voltSlash = /^\/volt\b:?\s*([\s\S]*)$/i.exec(body.prompt.trim());
  const bareRun = voltSlash ? /^run-([a-z0-9-]+)\b\s*([\s\S]*)$/.exec(voltSlash[1].trim()) : /^\/run-([a-z0-9-]+)\b\s*([\s\S]*)$/.exec(body.prompt.trim());
  const slashWorkflow = bareRun && !body.workflowId ? catalog.workflowById.get(bareRun[1]) : undefined;
  const voltHelp = voltSlash && !slashWorkflow
    ? [
        "The user typed " + (voltSlash[1].trim() ? `"${body.prompt.trim()}"` : '"/volt"') + " in the chat.",
        "",
        "/volt is VOLT's plugin command prefix, not a Rudra command. Answer in one short paragraph: workflows run as /volt:run-<workflow> as a full multi-phase run (phases in order, specialists in parallel, every deliverable tied to an outcome KPI), and they can also be launched from the Workflows tab or the /volt commands button on the home screen. Then list:",
        "",
        ...catalog.workflows.map((w) => `- /volt:run-${w.id}: ${w.name}`),
        "",
        "Entry commands: /volt:ask (ask anything), /volt:rudra (orchestrator with its own /commands), /volt:find-skill, /volt:services, /volt:design-finance-architecture, /volt:harness.",
        voltSlash[1].trim() ? `\nThe part typed after /volt was: "${voltSlash[1].trim()}". Suggest the closest workflow or entry command for it.` : "",
        "Do not run anything.",
      ]
        .filter(Boolean)
        .join("\n")
    : undefined;
  const runBody: RunInput = slashWorkflow
    ? { ...body, workflowId: slashWorkflow.id, prompt: bareRun![2].trim() || `Run the ${slashWorkflow.name} workflow.` }
    : voltHelp
      ? { ...body, prompt: voltHelp }
      : body;

  const session = getSession(runBody.sessionId);
  if (session.busy) return void res.status(409).json({ error: "A run is already in progress for this conversation. Wait for it to finish or stop it first.", code: "session_busy" });
  session.busy = true;

  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive", "X-Accel-Buffering": "no" });
  const controller = new AbortController();
  res.on("close", () => controller.abort());
  startHeartbeat(res);
  // End the run cleanly before the host's limit, so the answer written so far is kept instead of lost.
  const budget = runBudgetMs();
  const limitTimer = budget
    ? setTimeout(() => {
        emit({ type: "error", lane: ORCHESTRATOR_LANE, message: `This run reached its ${Math.round(budget / 1000)}-second time limit, so it stopped. The answer so far is shown. Ask a narrower question, or split the work into parts.` });
        controller.abort();
      }, budget)
    : undefined;
  // Model use per run, for the host log line at the end (audit trail: which model did what, at what estimated cost).
  const models = new ModelLedger();
  const emit: Emit = (e: VoltEvent) => {
    if (e.type === "usage" && e.model) models.add(e.model, e, e.costUsd ?? 0);
    if (!res.writableEnded) res.write(`data: ${JSON.stringify(e)}\n\n`);
  };

  const runMode: RunMode = runBody.demo || mode === "demo" ? "demo" : "live";
  const kind = runBody.workflowId ? "workflow" : runBody.agentId && runBody.agentId !== "rudra" ? "agent" : "orchestrate";
  const title = runBody.workflowId
    ? catalog.workflowById.get(runBody.workflowId)?.name ?? runBody.workflowId
    : runBody.agentId
      ? catalog.agentById.get(runBody.agentId)?.name ?? runBody.agentId
      : "All specialists";
  const runId = crypto.randomUUID();
  const startedAt = Date.now();
  // One line per run start and end in the host's logs, so a slow or cut-off run can be traced (no prompt text is logged).
  console.log(`[run] start ${runId} ${kind} ${runMode} quick=${kind === "orchestrate" && quickAsk(runBody.prompt)} direct=${kind === "orchestrate" && directAsk(runBody.prompt)} budget=${budget / 1000}s commit=${COMMIT}`);
  res.on("close", () => console.log(`[run] end ${runId} after ${Math.round((Date.now() - startedAt) / 1000)}s${controller.signal.aborted ? " (stopped or cut off)" : ""} models: ${models.summary()}`));
  emit({ type: "run_start", runId, sessionId: session.id, mode: runMode, model: runMode === "live" ? MODEL : "simulator", kind, title });
  if (runMode === "demo" && runBody.attachments?.length) emit({ type: "status", lane: ORCHESTRATOR_LANE, text: "Attached files are read in live mode only; this demo run ignores them" });
  if (runBody.template) emit({ type: "status", lane: ORCHESTRATOR_LANE, text: `Formatting template "${runBody.template.name}" attached` });
  // Rudra commands ("/compare ...") apply to Rudra runs only, not to a single specialist or a workflow.
  try {
    const commands = kind === "orchestrate" ? loadRudraCommands() : [];
    const command = kind === "orchestrate" ? matchCommand(runBody.prompt, commands) : null;
    if (command) emit({ type: "status", lane: ORCHESTRATOR_LANE, text: commandStatus(command) });

    if (runMode === "demo") await runDemo(catalog, runBody, emit, controller.signal);
    else await runLive(catalog, command ? { ...runBody, prompt: commandPrompt(runBody.prompt, command, commands) } : runBody, session, emit, controller.signal);
  } catch (err) {
    if (!controller.signal.aborted) emit({ type: "error", lane: ORCHESTRATOR_LANE, message: errorMessage(err) });
  } finally {
    clearTimeout(limitTimer);
    session.busy = false;
  }
  emit({ type: "done", sessionId: session.id });
  res.end();
});

// JSON errors for the API (for example an upload over the size limit), instead of Express's HTML page.
app.use("/api", (err: { status?: number; type?: string; message?: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const status = err.type === "entity.too.large" ? 413 : err.status && err.status < 500 ? err.status : 500;
  const error = status === 413 ? "That upload or request is larger than this endpoint allows." : status === 500 ? "Server error" : err.message;
  if (status === 500) console.error(err);
  res.status(status).json({ error, code: status === 413 ? "too_large" : undefined });
});

// Design artefacts (docs/design): plain documents, no data access, mounted before the app shell so a missing file
// is an honest 404 rather than the single-page fallback.
mountDesignDocs(app);

if (process.env.NODE_ENV === "production") {
  const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dist");
  // Hashed assets never change, so they are cached for good; index.html is always checked, so a reload after a deploy
  // picks up the new asset names. A missing asset is a 404, not the app page, so the browser reports it plainly.
  app.use(
    "/assets",
    express.static(path.join(dist, "assets"), { immutable: true, maxAge: "1y", fallthrough: false }),
  );
  app.use(express.static(dist, { setHeaders: (res, file) => file.endsWith(".html") && res.setHeader("Cache-Control", "no-cache") }));
  app.get(/^(?!\/api\/).*/, (_req, res) => {
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(path.join(dist, "index.html"));
  });
}

// On Vercel the app runs as a serverless function (api/index.ts) and Vercel owns the socket, so nothing listens here.
export default app;

const port = Number(process.env.PORT ?? 8787);
// The live USD to CAD rate (server/fx.ts): read when the server starts serving.
if (process.env.VERCEL) startFx();
if (!process.env.VERCEL) app.listen(port, security.host, () => {
  startFx();
  console.log(`VOLT Agentic Console API on http://${security.host}:${port} (${mode} mode, model ${MODEL}${security.token ? ", access token required" : ""})`);
  console.log(`Catalog: ${catalog.agents.length} agents, ${catalog.workflows.length} workflows, ${catalog.skills.length} skills from ${catalog.source.name}@${catalog.source.commit?.slice(0, 7) ?? "?"}`);
});
