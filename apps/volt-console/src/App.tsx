import { confirmDialog, toast } from "./ui";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CatalogResponse, RunKind, RunRequest } from "../shared/events";
import { fetchCatalog, fetchMe, listTemplates, listUploads, signOut, streamRun, UnauthorizedError, type AuthMode } from "./api";
import { SignIn } from "./components/SignIn";
import { History } from "./components/History";
import { Uploads } from "./components/Uploads";
import { Usage } from "./components/Usage";
import { mergeHistory } from "./history";
import { Projects } from "./components/Projects";
import { setFileClient } from "./download";
import { createProject, listChats, listProjects, loadActiveProject, migrateBrowserHistory, saveChat, setActiveProject } from "./projects";
import type { Project } from "../shared/projects";
import type { TemplateSummary } from "../shared/templates";
import { applyEvent, newRun, priorTurns, type Run } from "./runState";
import { Console } from "./components/Console";
import { Workflows } from "./components/Workflows";
import { ProcessFlows } from "./components/ProcessFlows";
import { ApprovalsInbox } from "./components/ApprovalsInbox";
import { ViewsPillar } from "./components/ViewsPillar";
import { UseCaseSwitcher } from "./components/UseCaseSwitcher";
import { USE_CASES } from "../shared/useCases";
import { FimPillar } from "./components/FimPillar";
import { AgentDrawer } from "./components/Agents";
import { Templates } from "./components/Templates";
import { TemplateContext } from "./exports";
import { nextVersion } from "./versions";
import { cad, chatUsage, modelName, setUsdCadRate, usageTotals } from "./usage";
import { Icon, Ring } from "./components/Icon";
import { setupProgress, setupSteps } from "./setup";
import { kpiScorecard } from "./charts/results";
import { errText } from "./netGuard";
import { dataStatusLine, NAV, navOf, presentDefault, spendLabel, type DataStatus } from "./pillars";
import { BankingEvents } from "./components/BankingEvents";
import { LedgerDesign } from "./components/LedgerDesign";
import { SkillFinder } from "./components/SkillFinder";
import { CloseBreaks } from "./components/CloseBreaks";
import { CloseVariance } from "./components/CloseVariance";
import { OrchestrationBrief } from "./components/OrchestrationBrief";

/** The four pillars' screens, plus the screens being folded into them (see pillars.ts) and Usage in the account menu. */
export type View = "process" | "fim" | "telemetry" | "skills" | "events" | "accounting" | "ledger" | "console" | "workflows" | "templates" | "history" | "usage" | "uploads" | "projects" | "architect" | "approvals" | "breaks" | "variance";

export function App() {
  const [catalog, setCatalog] = useState<CatalogResponse | null>(null);
  const [loadError, setLoadError] = useState("");
  const [theme, setTheme] = useState<"dark" | "light">(() => (localStorage.getItem("volt.theme") === "light" ? "light" : "dark"));
  const [present, setPresent] = useState(() => presentDefault(localStorage.getItem("volt.present")));
  // Footer status line: where the data comes from and when it was last refreshed (board-ready spec 2026-12-11).
  const [dataStatus, setDataStatus] = useState<DataStatus | null>(null);
  useEffect(() => {
    const read = () => void fetch("/api/finance/status").then((r) => (r.ok ? r.json() : null)).then(setDataStatus, () => setDataStatus(null));
    read();
    const t = setInterval(read, 5 * 60_000);
    return () => clearInterval(t);
  }, []);
  // Set during render, so charts drawn in this same render pick the matching palette (see screenPalette).
  document.documentElement.dataset.theme = theme;
  useEffect(() => {
    document.documentElement.dataset.present = present ? "on" : "off";
    localStorage.setItem("volt.theme", theme);
    localStorage.setItem("volt.present", present ? "on" : "off");
  }, [theme, present]);
  const [uploadCount, setUploadCount] = useState(0);
  const [bannerOff, setBannerOff] = useState(() => sessionStorage.getItem("volt.banner") === "off");
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>("token");
  const [me, setMe] = useState<string | null>(null);
  // The app opens on the VOLT console, the main chat.
  const [view, setView] = useState<View>("console");
  const [focus, setFocus] = useState<{ tab: string; n: number; arg?: string }>({ tab: "", n: 0 });
  // Banking pages link to each other for one business event (Business events -> Accounting events -> Data lineage).
  const goBank = (to: "events" | "accounting" | "fim", event: string) => {
    setFocus((f) => ({ tab: to === "fim" ? "trace" : "", n: f.n + 1, arg: event }));
    setView(to);
  };
  const [useCaseId, setUseCaseId] = useState(USE_CASES[0].id);
  const useCase = USE_CASES.find((u) => u.id === useCaseId) ?? USE_CASES[0];

  /** A request handed from the telemetry tab to the console composer. */
  const [seed, setSeed] = useState<{ text: string; n: number } | null>(null);
  /** Which tab the Usage screen opens on; the account card deep-links Billing. */
  const [usageTab, setUsageTab] = useState<"usage" | "billing">("usage");
  const goUsage = (tab: "usage" | "billing") => {
    setUsageTab(tab);
    setView("usage");
  };
  const [runs, setRuns] = useState<Run[]>([]);
  const runsRef = useRef(runs);
  runsRef.current = runs;
  const [history, setHistory] = useState<Run[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState(() => loadActiveProject());
  const [target, setTarget] = useState<string>("rudra");
  const [forceDemo, setForceDemo] = useState(false);
  /** "Opus" switch: every step of the next runs on Opus, and the chat stays there (see server/router.ts). */
  const [forceOpus, setForceOpus] = useState(false);
  const [review, setReview] = useState(false);
  // The top bar's Settings menu and the account card close on a click outside them or on Escape.
  const settings = useRef<HTMLDetailsElement>(null);
  const account = useRef<HTMLDetailsElement>(null);
  const [command, setCommand] = useState("");
  useEffect(() => {
    const close = (e: Event) => {
      for (const el of [settings.current, account.current]) {
        if (el?.open && (e.type === "keydown" ? (e as KeyboardEvent).key === "Escape" : !el.contains(e.target as Node))) el.open = false;
      }
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);
  /** Which provider the specialist workstreams run on; the lead stays on Claude. */
  const [engine, setEngine] = useState<"claude" | "auto" | "gpt" | "grok" | "mistral">(() => (localStorage.getItem("volt.engine") as "claude" | "auto" | "gpt" | "grok" | "mistral") || "claude");
  useEffect(() => localStorage.setItem("volt.engine", engine), [engine]);
  const [openAgent, setOpenAgent] = useState<string | null>(null);
  const [templates, setTemplates] = useState<TemplateSummary[]>([]);
  const [activeTemplate, setActiveTemplate] = useState("");
  const sessions = useRef(new Map<string, string>());
  const controllers = useRef(new Map<string, AbortController>());

  const load = useCallback(() => {
    setLoadError("");
    setNeedsSignIn(false);
    void fetchMe().then((m) => setMe(m.username), () => setMe(null));
    fetchCatalog().then((c) => (setUsdCadRate(c.fx), setCatalog(c)), (e) => (e instanceof UnauthorizedError ? (setAuthMode(e.auth), setNeedsSignIn(true)) : setLoadError(errText(e))));
    listTemplates().then(setTemplates, () => setTemplates([]));
    // Chats saved in this browser by earlier versions move to the server once, then the project list loads.
    void migrateBrowserHistory()
      .catch(() => 0)
      .then(listProjects)
      .then(setProjects, () => setProjects([]));
  }, []);
  useEffect(load, [load]);
  useEffect(() => {
    if (!catalog) return;
    listUploads().then((u) => setUploadCount(u.length), () => setUploadCount(0));
  }, [catalog, projectId, view]);
  // Download names carry the project as the client (see the naming convention in shared/export.ts).
  useEffect(() => setFileClient(projects.find((p) => p.id === projectId)?.name ?? ""), [projects, projectId]);

  // "Save to memory" on an answer updates the project list (see RunView).
  useEffect(() => {
    const onProject = (e: Event) => {
      const p = (e as CustomEvent<Project>).detail;
      setProjects((ps) => ps.map((x) => (x.id === p.id ? p : x)));
    };
    window.addEventListener("volt:project", onProject);
    return () => window.removeEventListener("volt:project", onProject);
  }, []);

  // The active project's saved chats, from the server.
  const reloadHistory = useCallback(() => void listChats(projectId).then((cs) => setHistory(cs.map((c) => c.run)), () => setHistory([])), [projectId]);
  useEffect(() => {
    if (!needsSignIn) reloadHistory();
  }, [reloadHistory, needsSignIn]);

  // Each finished run is saved on the server in its project, so chats are kept for good and open on any device.
  const saved = useRef(new Map<string, string>());
  useEffect(() => {
    for (const r of runs) {
      if (r.state === "running" || !r.text.trim()) continue;
      const mark = `${r.state}:${r.text.length}:${r.finishedAt ?? 0}`;
      if (saved.current.get(r.id) === mark) continue;
      saved.current.set(r.id, mark);
      void saveChat(r).then((ok) => ok || saved.current.delete(r.id));
    }
    setHistory((h) => {
      const next = mergeHistory(h, runs.filter((r) => (r.projectId ?? projectId) === projectId), Infinity);
      return next.length === h.length && next.every((r, i) => r === h[i]) ? h : next;
    });
  }, [runs, projectId]);

  // After a deploy, the page still names the old asset files, which the server no longer has. When nothing is running
  // (finished chats are already saved in History), reload once to pick up the new version; otherwise the action that
  // needed the file reports it (see STALE_PAGE).
  const busy = useRef(false);
  busy.current = runs.some((r) => r.state === "running");
  useEffect(() => {
    const onStale = () => {
      if (busy.current) return;
      try {
        const last = Number(sessionStorage.getItem("volt.reloadedAt") ?? 0);
        if (Date.now() - last < 60_000) return;
        sessionStorage.setItem("volt.reloadedAt", String(Date.now()));
      } catch {
        return;
      }
      window.location.reload();
    };
    window.addEventListener("vite:preloadError", onStale);
    return () => window.removeEventListener("vite:preloadError", onStale);
  }, []);

  const refreshTemplates = useCallback(async () => {
    const list = await listTemplates();
    setTemplates(list);
    setActiveTemplate((id) => (list.some((t) => t.id === id) ? id : ""));
  }, []);

  const start = useCallback(
    async (req: RunRequest, title: string, kind: RunKind) => {
      const sessionKey = req.workflowId ? `workflow:${crypto.randomUUID()}` : req.agentId && req.agentId !== "rudra" ? `agent:${req.agentId}` : "rudra";
      const run = { ...newRun(req.prompt, title, kind), attachments: req.attachments?.map((a) => a.name), files: req.attachments?.map(({ name, uploadId }) => ({ name, uploadId })), scorecard: kpiScorecard(req.scope?.kpis, catalog?.benchmarks ?? []), projectId };
      const controller = new AbortController();
      controllers.current.set(run.id, controller);
      setRuns((rs) => [...rs, { ...run, version: nextVersion(rs, req.prompt) }]);
      setView("console");
      const update = (fn: (r: Run) => Run) => setRuns((rs) => rs.map((r) => (r.id === run.id ? fn(r) : r)));
      try {
        // The chat's earlier turns go with every message, so "run again" or "same but for Q3" works even if the server lost the conversation.
        const history = req.workflowId ? undefined : priorTurns(runsRef.current);
        for await (const e of streamRun({ ...req, projectId, history, sessionId: sessions.current.get(sessionKey), demo: forceDemo || undefined, opus: forceOpus || undefined, review: review || undefined, engine: engine !== "claude" ? engine : undefined, templateId: activeTemplate || undefined }, controller.signal)) {
          // Kept from the start, so a run cut off before "done" still continues the same conversation.
          if (e.type === "run_start" && !req.workflowId) sessions.current.set(sessionKey, e.sessionId);
          if (e.type === "done") {
            sessions.current.set(sessionKey, e.sessionId);
            // Follow-ups to Rudra continue from a finished workflow's synthesis.
            if (req.workflowId) sessions.current.set("rudra", e.sessionId);
          }
          update((r) => applyEvent(r, e));
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          update((r) => applyEvent(r, { type: "error", lane: "rudra", message: errText(err) }));
        }
        update((r) => ({ ...r, state: controller.signal.aborted ? "stopped" : "done", finishedAt: Date.now() }));
      } finally {
        controllers.current.delete(run.id);
      }
    },
    [forceDemo, forceOpus, review, activeTemplate, projectId, catalog],
  );

  const openRun = (run: Run) => {
    saved.current.set(run.id, `${run.state}:${run.text.length}:${run.finishedAt ?? 0}`);
    setRuns((rs) => (rs.some((r) => r.id === run.id) ? rs : [...rs, run]));
    setView("console");
  };

  /** A new chat: the screen is cleared and the next question starts a fresh conversation. Earlier chats stay in History. */
  const newChat = async (): Promise<boolean> => {
    const working = runs.some((r) => r.state === "running");
    if (working && !(await confirmDialog("A run is still working. Stop it and start a new chat?", "Stop and start"))) return false;
    controllers.current.forEach((c) => c.abort());
    sessions.current.clear();
    setRuns([]);
    setOpenAgent(null);
    setView("console");
    return true;
  };

  /** Switching project starts a new chat there, so one project's conversation never carries into another. */
  const switchProject = async (id: string) => {
    if (id === "new") {
      const name = window.prompt("Name of the new project (for example a client or an engagement)")?.trim();
      if (!name) return;
      try {
        const p = await createProject(name);
        setProjects((ps) => [...ps, p]);
        id = p.id;
      } catch (e) {
        return void toast(e instanceof Error ? e.message : String(e), "error");
      }
    }
    if (id === projectId || !(await newChat())) return;
    setActiveProject(id);
    setProjectId(id);
  };

  const stop = (runId: string) => {
    controllers.current.get(runId)?.abort();
    setRuns((rs) => rs.map((r) => (r.id === runId ? { ...r, state: "stopped", finishedAt: Date.now() } : r)));
  };

  if (needsSignIn) return <SignIn mode={authMode} onSignedIn={load} />;
  if (loadError) return <div className="empty">Could not load the VOLT catalog: {loadError}</div>;
  if (!catalog)
    return (
      <div className="skeleton-page" role="status" aria-label="Loading VOLT capabilities">
        <div className="skeleton" style={{ height: 36, width: 220 }} />
        <div className="skeleton" style={{ height: 18, width: "60%" }} />
        <div className="skeleton-grid">
          {[0, 1, 2, 3].map((n) => (
            <div key={n} className="skeleton" style={{ height: 96 }} />
          ))}
        </div>
      </div>
    );

  const live = catalog.mode === "live" && !forceDemo;
  const memoryCount = projects.find((p) => p.id === projectId)?.memory.length ?? 0;
  const steps = setupSteps({ uploads: uploadCount, memory: memoryCount, templates: templates.length, chats: history.length + runs.length });
  const progress = setupProgress(steps);
  const spend = usageTotals(chatUsage([...history, ...runs.filter((r) => !history.some((h) => h.id === r.id))])).cost;
  // The side bar (see pillars.ts): Workspace, Industry solutions > Banking, Admin.
  const activeNav = navOf(view);
  const banner = !present && !bannerOff && view !== "console" ? (!live ? { text: "VOLT is in demo mode: routing is real, the written analysis is simulated.", cta: "", go: undefined } : null) : null;

  return (
    <div className="app v2 has-side">
      <aside className="side-nav" aria-label="Main">
        <div className="brand">
          <img className="brand-mark" src="/brand/volt-mark.png" alt="VOLT" />
        </div>
        {NAV.map((g) => (
          <div key={g.title} className="sn-group">
            <div className="sn-h">{g.title}</div>
            <div>
              {g.items.map((n) => (
                <button key={n.id} className={`sn-item${activeNav === n.id ? " on" : ""}`} aria-current={activeNav === n.id ? "page" : undefined} title={n.full} onClick={() => { setFocus((f) => ({ tab: "", n: f.n + 1 })); n.id === "usage" ? goUsage("usage") : setView(n.view); }}>
                  <Icon name={n.icon} size={14} /> {n.label}
                </button>
              ))}
            </div>
            {g.soon?.map((x) => (
              <div key={x} className="sn-item sn-soon" aria-disabled="true" title={`${x} industry pack: coming soon`}>
                <Icon name="ledger" size={14} /> {x} <span>Coming soon</span>
              </div>
            ))}
          </div>
        ))}
        <div className="sn-foot" role="status"><i className={`sn-dot${dataStatus?.source === "warehouse" ? " live" : ""}`} aria-hidden="true" />{dataStatusLine(dataStatus)}</div>
      </aside>
      <header className="topbar">
        {banner && (
          <div className="banner" role="status">
            <Icon name="warn" size={16} />
            <span>{banner.text}</span>
            {banner.go && (
              <button className="btn dark sm" onClick={banner.go}>
                {banner.cta}
              </button>
            )}
            <button className="banner-x" aria-label="Dismiss" onClick={() => (sessionStorage.setItem("volt.banner", "off"), setBannerOff(true))}>
              ×
            </button>
          </div>
        )}
        <UseCaseSwitcher
          engagements={projects.length ? projects : [{ id: projectId, name: "General" }]}
          engagementId={projectId}
          onEngagement={(id) => void switchProject(id)}
          useCases={USE_CASES}
          useCaseId={useCase.id}
          onUseCase={setUseCaseId}
        />
        <div className="wb-status" aria-label="Status">
          Mode: <b>{live ? "Live agentic flow" : "Demo"}</b> · Scenario: <b>{useCase.name}</b> · Data: <b>Databricks</b>
        </div>
        <form
          className="command-bar"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            const prompt = command.trim();
            if (!prompt) return;
            setCommand("");
            void start({ prompt }, "All specialists", "orchestrate");
          }}
        >
          <Icon name="search" size={16} />
          <input value={command} onChange={(e) => setCommand(e.target.value)} placeholder="Ask VOLT or search…" aria-label="Ask VOLT or search" title="Ask VOLT: run a use case, trace a number, draw a view" />
        </form>
        <div className="pills">
          <button className="pill admin-only spend-pill" title="Estimated AI spend on the chats saved in this project over the last 30 days, at list price. Open Usage & billing for the detail." onClick={() => goUsage("usage")}>
            <Icon name="coin" size={16} /> {spendLabel(cad(spend))}
          </button>
          {progress.done < progress.total && view !== "console" && (
            <button className="pill admin-only ring-pill" title="Setup progress: open the checklist (also under Help in the account menu)" onClick={() => (setView("console"), window.dispatchEvent(new Event("volt:setup-open")))}>
              <Ring done={progress.done} total={progress.total} /> ({progress.done}/{progress.total})
            </button>
          )}
          <button className="pill icon plus" aria-label="New chat" title="New chat" onClick={newChat}>
            <Icon name="plus" size={18} />
          </button>
        </div>
        <span className="usage admin-only" title={live && catalog.routing ? `VOLT picks the model for each step: Haiku triages, Sonnet answers quick asks and specialist work, Opus leads deliverables. Each answer shows the models that ran it.` : undefined}>
          Agent mode: <b>{live ? (catalog.routing ? "Auto" : modelName(catalog.model)) : "Demo"}</b>
        </span>
        <details className="settings-menu admin-only" ref={settings}>
          <summary className="btn ghost sm" aria-label="Run settings">Run settings</summary>
          <div className="settings-pop" role="group" aria-label="Run settings">
            <div className="row"><span className={`badge ${live ? "live" : ""}`}>{live ? "Live" : "Demo"}</span><span className="muted" style={{ fontSize: "var(--fs-3)" }}>Default model: {catalog.model}</span></div>
            {catalog.mode === "live" && (
              <label className="row body">
                <input type="checkbox" checked={forceDemo} onChange={(e) => setForceDemo(e.target.checked)} /> Demo mode (simulated answers, no model spend)
              </label>
            )}
            {live && (
              <label className="row body" title="A chat that has used Opus stays on Opus.">
                <input type="checkbox" checked={forceOpus} onChange={(e) => setForceOpus(e.target.checked)} /> Run every step on Opus
              </label>
            )}
            {live && (
              <label className="row body" title="A separate reviewer model checks the answer against your request and hands back gaps. At most three hand-backs, then it stops and says what is left.">
                <input type="checkbox" checked={review} onChange={(e) => setReview(e.target.checked)} /> Independent review (max 3 rounds)
              </label>
            )}
            {live && (catalog.engines?.gpt || catalog.engines?.grok || catalog.engines?.mistral) && (
              <label className="row body" title="Which provider runs the specialist workstreams. The decision weighs the task's stakes, capability fit and token cost; the lead and high-stakes finance work stay on Claude Opus.">
                Specialists
                <select className="select" value={engine} onChange={(e) => setEngine(e.target.value as typeof engine)}>
                  <option value="claude">Claude</option>
                  <option value="auto">Auto (cheapest fit)</option>
                  {catalog.engines?.gpt && <option value="gpt">GPT</option>}
                  {catalog.engines?.grok && <option value="grok">Grok</option>}
                  {catalog.engines?.mistral && <option value="mistral">Mistral (Large / DeepSeek / GLM Flash)</option>}
                </select>
              </label>
            )}
          </div>
        </details>
        <button className="btn ghost sm" onClick={() => setPresent(!present)} title={present ? "Client-safe view is on: cost, tokens, model names and admin screens are hidden. Turn it off to see them." : "Turn the client-safe view back on before showing the console to a client"} aria-pressed={present}>
          {present ? "Client-safe" : "Admin view"}
        </button>
          {me ? (
            <details className="top-account" ref={account}>
              <summary className="top-avatar" title={`Signed in as ${me}`} aria-label={`Account menu for ${me}`}>
                <span aria-hidden="true" style={{ fontWeight: 700 }}>{me.slice(0, 1).toUpperCase()}</span>
                <span className="presence" />
              </summary>
              <div className="account-pop" role="group" aria-label="Account">
                <div className="account-id">
                  <b>{me}</b>
                  <span className="muted">{live ? "Live" : "Demo"} · signed in</span>
                </div>
                <label className="row body template-pick">
                  Template
                  <select className="select" value={activeTemplate} onChange={(e) => setActiveTemplate(e.target.value)}>
                    <option value="">None</option>
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.kind === "powerpoint" ? "PowerPoint" : t.kind === "excel" ? "Excel" : "Word"})
                      </option>
                    ))}
                  </select>
                </label>
                {!present && (
                  <button onClick={() => (account.current && (account.current.open = false), goUsage("usage"))}>
                    <Icon name="usage" size={16} /> Usage
                  </button>
                )}
                {!present && (
                  <button onClick={() => (account.current && (account.current.open = false), goUsage("billing"))}>
                    <Icon name="coin" size={16} /> Billing
                  </button>
                )}
                <button onClick={() => { account.current && (account.current.open = false); setView("console"); localStorage.setItem("volt.setup.open", "yes"); window.dispatchEvent(new Event("volt:setup-open")); }}>
                  <Icon name="help" size={16} /> Help: get started checklist
                </button>
                <button onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
                  <Icon name="spark" size={16} /> {theme === "dark" ? "Light theme" : "Dark theme"}
                </button>
                <button
                  onClick={async () => {
                    account.current && (account.current.open = false);
                    if (!(await confirmDialog(`Sign out ${me}?`, "Sign out"))) return;
                    await signOut();
                    load();
                  }}
                >
                  <Icon name="user" size={16} /> Sign out
                </button>
              </div>
            </details>
          ) : (
            <div className="top-avatar" title="Signed in" role="img" aria-label="Signed in">
              <Icon name="user" size={18} />
              <span className="presence" />
            </div>
          )}
      </header>
      <TemplateContext.Provider value={activeTemplate}>
      <div className="shell-body">
      <main className="main">
        {(view === "process" || view === "breaks" || view === "variance" || view === "telemetry" || view === "approvals") && (
          <div className="pf-toggle orch-tabs" role="tablist" aria-label="Close views">
            {([["process", "Close process"], ["breaks", "Breaks"], ["variance", "Variance"], ["telemetry", "Agent telemetry"], ["approvals", "Approvals inbox"]] as const).map(([v, label]) => (
              <button key={v} role="tab" aria-selected={view === v} className={view === v ? "on" : ""} onClick={() => setView(v)}>{label}</button>
            ))}
          </div>
        )}
        {view === "breaks" && <CloseBreaks onAsk={(text) => { setSeed((s) => ({ text, n: (s?.n ?? 0) + 1 })); setView("console"); }} onVariance={() => setView("variance")} />}
        {view === "variance" && <CloseVariance onAsk={(text) => { setSeed((s) => ({ text, n: (s?.n ?? 0) + 1 })); setView("console"); }} />}
        {view === "telemetry" && <OrchestrationBrief onAsk={(text) => { setSeed((s) => ({ text, n: (s?.n ?? 0) + 1 })); setView("console"); }} />}
        {view === "telemetry" && <div className="tel-approvals"><ApprovalsInbox /></div>}
        {view === "approvals" && <ApprovalsInbox />}
        {view === "console" && (
          <Console setup={steps} onNavigate={(v) => setView(v as View)} recent={history.slice(0, 8)} onOpenRecent={openRun} catalog={catalog} runs={runs} target={target} setTarget={setTarget} live={live} onStart={start} onStop={stop} onOpenAgent={setOpenAgent} userName={me} seed={seed} />
        )}
        {view === "architect" && <ViewsPillar key={`v${focus.n}`} initial={(["map", "arch", "life", "operating"].includes(focus.tab) ? focus.tab : "map") as "map" | "arch" | "life" | "operating"} />}
        {view === "process" && <ProcessFlows key={`p${focus.n}`} future={focus.tab === "future"} />}
        {view === "fim" && <FimPillar key={`f${focus.n}`} initial={focus.tab === "schema" || focus.tab === "catalog" ? focus.tab : "trace"} event={focus.arg} />}
        {view === "events" && <BankingEvents key={`e${focus.n}`} page="events" initial={focus.arg} onGo={goBank} />}
        {view === "accounting" && <BankingEvents key={`a${focus.n}`} page="accounting" initial={focus.arg} onGo={goBank} />}
        {view === "ledger" && <LedgerDesign onGo={goBank} />}
        {view === "skills" && <SkillFinder catalog={catalog} onOpenAgent={setOpenAgent} />}
        {view === "workflows" && <Workflows key={projectId} projectId={projectId} catalog={catalog} live={live} onLaunch={start} onOpenAgent={setOpenAgent} />}
        {view === "templates" && <Templates templates={templates} refresh={refreshTemplates} activeTemplate={activeTemplate} setActiveTemplate={setActiveTemplate} />}
        {view === "history" && (
          <History
            projectId={projectId}
            projectName={projects.find((p) => p.id === projectId)?.name ?? "General"}
            history={history}
            onOpen={openRun}
            onDeleted={(id) => {
              setHistory((h) => h.filter((r) => r.id !== id));
              setRuns((rs) => rs.filter((r) => r.id !== id));
            }}
            onRestored={reloadHistory}
          />
        )}
        {view === "projects" && <Projects projects={projects} projectId={projectId} onChange={(p) => setProjects((ps) => ps.map((x) => (x.id === p.id ? p : x)))} />}
        {view === "uploads" && <Uploads key={projectId} projectName={projects.find((p) => p.id === projectId)?.name ?? "General"} />}
        {view === "usage" && (
          <Usage
            tab={usageTab}
            history={history}
            onOpenChat={(chatRuns) => {
              setRuns((rs) => [...rs, ...chatRuns.filter((c) => !rs.some((r) => r.id === c.id))]);
              setView("console");
            }}
          />
        )}
      </main>
      </div>
      </TemplateContext.Provider>
      {openAgent && (
        <AgentDrawer
          catalog={catalog}
          agentId={openAgent}
          onClose={() => setOpenAgent(null)}
          onChat={(id) => {
            setTarget(id);
            setOpenAgent(null);
            setView("console");
          }}
        />
      )}
    </div>
  );
}
