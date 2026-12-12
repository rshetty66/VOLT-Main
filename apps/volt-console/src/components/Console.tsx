import { toast } from "../ui";
import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import type { CatalogResponse, RunKind, RunRequest } from "../../shared/events";
import { runGates } from "../gates";
import { RUN_STATUS_LABEL, runStatus, summariseWork, type Run } from "../runState";
import { cad, modelName, modelsLine, modelsOf } from "../usage";
import { Markdown } from "./Markdown";
import { RunVisuals } from "../charts/RunVisuals";
import { DownloadMenu } from "./DownloadMenu";
import { addMemory } from "../projects";
import { FileCards } from "./FileCards";
import { AgentStage } from "./AgentStage";
import { RunTimeline } from "./RunTimeline";
import { keyPoints, SHORT_ANSWER } from "../runDigest";
import type { Lane } from "../runState";
import { runDeliverable } from "../exports";
import { chatVersions } from "../versions";
import { getUpload, listUploads, uploadAttachment, type UploadMeta } from "../api";
import { shouldOptimize } from "../../shared/optimize";
import { defaultTailored, detectType, type Tailored } from "../../shared/questionSets";
import { recentChatLabel } from "../recentChatLabel";
import { AgentPicker } from "./AgentPicker";
import { PromptReview } from "./PromptReview";
import { GetStarted } from "./GetStarted";
import { Icon } from "./Icon";
import { STARTERS } from "../starters";
import { voltCommandGroups } from "../voltCommands";
import { PROMPT_IDEAS } from "../promptIdeas";
import type { SetupStep } from "../setup";
import { ATTACH_EXTENSIONS, ATTACH_MAX_BYTES, ATTACH_MAX_CHARS_TOTAL, ATTACH_MAX_FILES } from "../../shared/attachments";
import { ZoomPane } from "./ZoomPane";

interface Props {
  /** Setup checklist for the empty home screen, and where its steps lead. */
  setup?: SetupStep[];
  onNavigate?: (view: string) => void;
  /** The latest saved chats, shown on the empty home screen. */
  recent?: Run[];
  onOpenRecent?: (run: Run) => void;
  catalog: CatalogResponse;
  runs: Run[];
  target: string;
  setTarget: (id: string) => void;
  live: boolean;
  onStart: (req: RunRequest, title: string, kind: RunKind) => void;
  onStop: (runId: string) => void;
  onOpenAgent: (id: string) => void;
  /** The signed-in name, for the greeting. */
  userName?: string | null;
  /** A request handed over from another tab (an agent ask in [04]); `n` changes each time so the same text refills. */
  seed?: { text: string; n: number } | null;
}

/** Board-ready headline under the greeting: what is ready to use, as numbers from the catalog. */
export function homeHeadline(c: Pick<CatalogResponse, "agents" | "workflows">): string {
  return `Ask in your own words: ${c.agents.length} specialists and ${c.workflows.length} playbooks are ready.`;
}

const greeting = (h = new Date().getHours()) => (h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening");

export function Console({ catalog, runs, target, setTarget, live, onStart, onStop, onOpenAgent, recent = [], onOpenRecent, setup, onNavigate, userName, seed }: Props) {
  const [prompt, setPrompt] = useState("");
  // The chat column's width, drag-set on the right-edge grip and remembered across visits.
  const [chatWidth, setChatWidth] = useState<number | null>(() => {
    const v = Number(localStorage.getItem("volt.chatWidth"));
    return Number.isFinite(v) && v >= 720 ? v : null;
  });
  const dragWidth = (e: ReactPointerEvent) => {
    const el = (e.currentTarget as HTMLElement).parentElement;
    if (!el) return;
    const left = el.getBoundingClientRect().left;
    const clamp = (x: number) => Math.min(Math.max(x, 720), window.innerWidth - 80);
    const move = (ev: PointerEvent) => setChatWidth(clamp(ev.clientX - left));
    const up = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      const w = Math.round(clamp(ev.clientX - left));
      setChatWidth(w);
      localStorage.setItem("volt.chatWidth", String(w));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const [files, setFiles] = useState<{ name: string; text: string; chars: number; truncated: boolean; id?: string }[]>([]);
  const [reading, setReading] = useState(0);
  const [fileError, setFileError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const promptBox = useRef<HTMLTextAreaElement>(null);
  // The pinned message box's height pads the end of the chat, so the last lines of an answer are never hidden under it.
  const composer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = composer.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const set = () => document.documentElement.style.setProperty("--composer-h", `${el.offsetHeight}px`);
    const ro = new ResizeObserver(set);
    ro.observe(el);
    set();
    return () => {
      ro.disconnect();
      document.documentElement.style.removeProperty("--composer-h");
    };
  }, []);
  const [library, setLibrary] = useState<UploadMeta[] | null>(null);
  // A review owns one request. A late response must never replace a new review, even for identical input.
  const [optimizing, setOptimizing] = useState<{ original: string; status: "loading" | "ready"; tailored?: Tailored } | null>(null);
  const review = useRef<AbortController | null>(null);
  const cancelReview = () => {
    review.current?.abort();
    review.current = null;
    setOptimizing(null);
  };
  const optimize = async (original: string) => {
    review.current?.abort();
    const request = new AbortController();
    review.current = request;
    setOptimizing({ original, status: "loading" });
    let tailored: Tailored | undefined;
    try {
      const r = await fetch("/api/tailor", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt: original }), signal: request.signal });
      const got = r.ok ? (await r.json())?.tailored : undefined;
      if (got && typeof got.type === "string" && typeof got.ask === "string" && got.examples && typeof got.examples === "object") tailored = got;
    } catch {
      if (request.signal.aborted) return;
    }
    // Without a usable reply the form still opens, with the type's generic examples as defaults.
    if (review.current === request) setOptimizing({ original, status: "ready", tailored: tailored ?? defaultTailored(detectType(original)) });
  };
  useEffect(() => {
    setOptimizing(null);
    return () => {
      review.current?.abort();
      review.current = null;
    };
  }, [runs, target, live]);
  const running = runs.some((r) => r.state === "running");
  const targetAgent = catalog.agents.find((a) => a.id === target);

  // A new run scrolls into view at its start, so the answer is read from the top.
  useEffect(() => {
    const last = runs[runs.length - 1];
    const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (last) document.getElementById(`run-${last.id}`)?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
  }, [runs.length]);

  const addFile = (got: { name: string; text: string; chars: number; truncated: boolean; id?: string }) =>
    setFiles((fs) => {
      const total = fs.filter((f) => f.name !== got.name).reduce((n, f) => n + f.chars, 0) + got.chars;
      if (total > ATTACH_MAX_CHARS_TOTAL) {
        setFileError("The attached files are too long in total. Remove one or attach a shorter file.");
        return fs;
      }
      return [...fs.filter((f) => f.name !== got.name), got];
    });

  const openLibrary = () => (library ? setLibrary(null) : void listUploads().then(setLibrary));
  const useUpload = async (u: UploadMeta) => {
    setFileError("");
    if (files.length >= ATTACH_MAX_FILES && !files.some((f) => f.name === u.name)) return void setFileError(`At most ${ATTACH_MAX_FILES} files per request.`);
    try {
      addFile(await getUpload(u.id));
      setLibrary(null);
    } catch (e) {
      setFileError(e instanceof Error ? e.message : String(e));
    }
  };

  const attach = async (list: FileList | null) => {
    if (!list?.length) return;
    setFileError("");
    for (const file of Array.from(list)) {
      if (files.length + 1 > ATTACH_MAX_FILES) return void setFileError(`At most ${ATTACH_MAX_FILES} files per request.`);
      if (file.size > ATTACH_MAX_BYTES) {
        setFileError(`${file.name} is larger than 4 MB.`);
        continue;
      }
      setReading((n) => n + 1);
      try {
        addFile(await uploadAttachment(file));
      } catch (e) {
        setFileError(`${file.name}: ${e instanceof Error ? e.message : String(e)}`);
      } finally {
        setReading((n) => n - 1);
      }
    }
    if (fileInput.current) fileInput.current.value = "";
  };

  // A starter card or a prompt idea fills the message box for editing; nothing is sent until Run.
  const [ideas, setIdeas] = useState(false);
  const [voltCmds, setVoltCmds] = useState(false);
  const fill = (text: string) => {
    cancelReview();
    setPrompt(text);
    setIdeas(false);
    requestAnimationFrame(() => {
      const box = promptBox.current;
      if (box) (box.focus(), box.setSelectionRange(text.length, text.length));
    });
  };

  useEffect(() => {
    if (seed?.text) fill(seed.text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed?.n]);

  // Reruns use the exact previous prompt, leaving the draft and attachments alone.
  const regenerate = (text: string) => {
    const agentMode = target !== "rudra";
    onStart({ prompt: text, agentId: agentMode ? target : undefined }, agentMode ? targetAgent?.name ?? target : "All specialists", agentMode ? "agent" : "orchestrate");
  };

  const send = (text: string, opts: { knowledge?: boolean; web?: boolean } = {}) => {
    if (!text.trim() || reading > 0 || running) return;
    const agentMode = target !== "rudra";
    onStart({ prompt: text.trim(), agentId: agentMode ? target : undefined, knowledge: opts.knowledge, web: opts.web, attachments: files.length ? files.map(({ name, text, id }) => ({ name, text, uploadId: id })) : undefined }, agentMode ? targetAgent?.name ?? target : "All specialists", agentMode ? "agent" : "orchestrate");
    setPrompt("");
    setFiles([]);
    setFileError("");
  };
  const submit = () => {
    if (!prompt.trim() || reading > 0 || running || review.current) return;
    if (live && target === "rudra" && shouldOptimize(prompt)) void optimize(prompt);
    else send(prompt);
  };
  const confirmReview = (text: string, opts: { knowledge?: boolean; web?: boolean } = {}) => {
    if (!review.current || !optimizing || optimizing.status === "loading" || running || reading > 0 || !text.trim()) return;
    cancelReview();
    send(text, opts);
  };

  const versions = chatVersions(runs);
  return (
    <div className={`console${runs.length === 0 ? " is-home" : ""}`}
         style={{ position: "relative", ...(chatWidth ? { width: chatWidth, maxWidth: "none" } : {}) }}>
      <div role="separator" aria-orientation="vertical" aria-label="Drag to widen the chat"
           title="Drag to widen the chat - double-click to reset"
           onPointerDown={dragWidth}
           onDoubleClick={() => { setChatWidth(null); localStorage.removeItem("volt.chatWidth"); }}
           style={{ position: "absolute", top: 0, bottom: 0, right: -14, width: 14, cursor: "col-resize",
                    touchAction: "none", zIndex: 6 }} />
      {runs.length === 0 && (
        <>
          <h1 className="home-greeting">{greeting()}{userName ? `, ${userName}` : ""}</h1>
          <p className="home-sub">{homeHeadline(catalog)}</p>
          <div className="stack home-below">
            <div className="starters">
              {STARTERS.map((st) => (
                <button key={st.title} className="starter" onClick={() => fill(st.prompt)} title={`${st.title}: ${st.description}`}>
                  <span className="starter-icon" aria-hidden="true"><Icon name={st.icon} size={14} /></span>
                  <span className="starter-title">{st.title}</span>
                  <span className="starter-desc">{st.description}</span>
                  <span className="phone-only starter-short">{st.phoneTitle}</span>
                </button>
              ))}
            </div>
            <div className="home-row">
              <div className="home-left">
                <div className="ideas volt-cmds">
                  <button className="btn ghost" aria-haspopup="menu" aria-expanded={voltCmds} onClick={() => setVoltCmds((o) => !o)} title="Every /volt command and what it does">
                    <Icon name="workflows" size={14} /> /volt commands
                  </button>
                  {voltCmds && (
                    <div className="ideas-pop" role="menu" onKeyDown={(e) => e.key === "Escape" && setVoltCmds(false)}>
                      <div className="micro ideas-group">Click a command to fill the message box. /volt:run-&lt;workflow&gt; launches that workflow.</div>
                      {voltCommandGroups(catalog.workflows).map((g) => (
                        <div key={g.group} role="group" aria-label={g.group}>
                          <div className="micro ideas-group">{g.group}</div>
                          {g.items.map((c) => (
                            <button key={c.cmd} role="menuitem" className="ideas-item volt-cmd-item" onClick={() => { fill(c.cmd + " "); setVoltCmds(false); }} title={c.description}>
                              <code>{c.cmd}</code>
                              <span className="volt-cmd-desc">{c.description}</span>
                            </button>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                {recent.length > 0 && (
                  <section className="recent-list" aria-label="Recent chats">
                    <div className="micro"><Icon name="history" size={14} /> Recent chats</div>
                    {recent.map((r) => (
                      <button key={r.id} className="recent" onClick={() => onOpenRecent?.(r)} title={r.prompt.slice(0, 300)}>
                        <span className="recent-icon" aria-hidden="true"><Icon name="console" size={14} /></span>
                        <span className="recent-title">{recentChatLabel(r.prompt)}</span>
                        <time className="muted" dateTime={new Date(r.startedAt).toISOString()}>
                          <span className="recent-full-date">{new Date(r.startedAt).toLocaleDateString(undefined, { dateStyle: "medium" })}</span>
                          <span className="phone-only" aria-hidden="true">{new Date(r.startedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
                        </time>
                      </button>
                    ))}
                  </section>
                )}
              </div>
              {setup && setup.some((s) => !s.done) && (
                <div className="admin-only">
                <GetStarted
                  steps={setup}
                  onGo={(s) => {
                    if (s.view) onNavigate?.(s.view);
                    else promptBox.current?.focus();
                  }}
                />
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {runs.map((run) => (
        <RunView key={run.id} run={run} versions={versions} onStop={() => onStop(run.id)} onRegenerate={running ? undefined : () => regenerate(run.prompt)} />
      ))}
      <div ref={composer} className={`composer ${runs.length === 0 ? "home" : ""}`}>
        <input ref={fileInput} type="file" multiple hidden accept={ATTACH_EXTENSIONS.map((e) => `.${e}`).join(",")} onChange={(e) => void attach(e.target.files)} />
        {optimizing?.status === "ready" && optimizing.tailored && (
          <PromptReview
            key={optimizing.original}
            original={optimizing.original}
            tailored={optimizing.tailored}
            files={files.map((f) => f.name)}
            reading={reading > 0}
            onAttach={() => fileInput.current?.click()}
            disabled={running || reading > 0}
            onSend={(text, opts) => confirmReview(text, opts)}
            onSendOriginal={() => confirmReview(optimizing.original)}
            onCancel={cancelReview}
          />
        )}
        {optimizing?.status === "loading" && (
          <div className="card optimize-card" role="region" aria-label="Optimized prompt">
            <div className="micro">Review your prompt</div>
            <div className="muted" role="status"><span className="spinner" style={{ width: 10, height: 10 }} /> Tailoring the questions to your question. Nothing has been sent to the specialists.</div>
            <div className="row"><button className="btn ghost" onClick={cancelReview}>Cancel</button></div>
          </div>
        )}
        {!optimizing && (
        <div className="card">
          <div className="row">
            <span className="micro talk-to"><Icon name="agents" size={14} /> Talk to</span>
            <AgentPicker agents={catalog.agents} value={target} onChange={setTarget} />
            {target !== "rudra" && (
              <button className="btn ghost sm" onClick={() => onOpenAgent(target)}>
                About this agent
              </button>
            )}
          </div>
          <textarea
            ref={promptBox}
            className="textarea"
            aria-label="Message"
            placeholder={target === "rudra" ? "Describe the client situation and what you need, in your own words" : `Ask ${targetAgent?.name ?? target}`}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !optimizing) submit();
            }}
          />
          {(files.length > 0 || reading > 0 || fileError) && (
            <div className="row">
              {files.map((f) => (
                <span key={f.name} className="chip" title={f.truncated ? "Long file: only the first part is used" : undefined}>
                  {f.name}
                  {f.truncated ? " (partly)" : ""}
                  <button className="btn ghost sm icon" aria-label={`Remove ${f.name}`} onClick={() => setFiles((fs) => fs.filter((x) => x.name !== f.name))}>
                    <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
                      <path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                    </svg>
                  </button>
                </span>
              ))}
              {reading > 0 && (
                <span className="muted" style={{ fontSize: "var(--fs-3)" }} role="status">
                  <span className="spinner" style={{ width: 10, height: 10 }} /> Reading...
                </span>
              )}
              {fileError && (
                <span className="upload-error" role="alert">
                  {fileError}
                </span>
              )}
            </div>
          )}
          {library && (
            <div className="stack" style={{ gap: 4 }}>
              {library.length === 0 ? (
                <span className="muted" style={{ fontSize: "var(--fs-3)" }}>The uploads library is empty. Attach a file first.</span>
              ) : (
                library.map((u) => (
                  <button key={u.id} className="btn ghost sm" style={{ justifyContent: "flex-start", textAlign: "left" }} onClick={() => void useUpload(u)}>
                    {u.name} · {u.chars.toLocaleString()} chars
                  </button>
                ))
              )}
            </div>
          )}
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span className="muted" style={{ fontSize: "var(--fs-3)" }}>
              Ctrl/⌘ + Enter to send{runs.length > 0 ? " · follow-ups keep the conversation" : ""}
            </span>
            <div className="row">
              <div className="ideas">
                <button className="btn ghost" aria-haspopup="menu" aria-expanded={ideas} onClick={() => setIdeas((o) => !o)}>
                  <Icon name="spark" size={14} /> Prompt ideas
                </button>
                {ideas && (
                  <div className="ideas-pop" role="menu" onKeyDown={(e) => e.key === "Escape" && setIdeas(false)}>
                    {PROMPT_IDEAS.map((g) => (
                      <div key={g.group} role="group" aria-label={g.group}>
                        <div className="micro ideas-group">{g.group}</div>
                        {g.ideas.map((idea) => (
                          <button key={idea} role="menuitem" className="ideas-item" onClick={() => fill(idea)}>
                            {idea}
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <button className="btn" disabled={running} onClick={openLibrary} title="Reuse a file you uploaded in any chat">
                <Icon name="uploads" size={14} /> From uploads
              </button>
              <button className="btn" disabled={running || files.length >= ATTACH_MAX_FILES} onClick={() => fileInput.current?.click()} title="PDF, JPEG, PNG, Word, Excel, PowerPoint, CSV, text, Markdown or JSON, up to 4 MB each. Kept in Uploads for other chats.">
                <Icon name="clip" size={14} /> Attach files
              </button>
              <button className="btn primary" disabled={!prompt.trim() || running || reading > 0 || Boolean(optimizing)} onClick={() => submit()}>
                {running ? "Working…" : <><Icon name="send" size={14} /> Run</>}
              </button>
            </div>
          </div>
        </div>)}
      </div>
    </div>
  );
}

/**
 * When a run finishes, brings its end into view just above the pinned message box. It runs after the new-run scroll
 * settles, and only when the end is within a screen of view, so it never pulls a reader away from a long answer.
 */
function scrollEndIntoView(runId: string) {
  const run = document.getElementById(`run-${runId}`);
  const main = run?.closest(".main");
  if (!run || !main) return;
  const box = document.querySelector(".composer")?.getBoundingClientRect();
  const pinned = box && getComputedStyle(document.querySelector(".composer")!).position === "sticky";
  const floor = pinned ? box.top : main.getBoundingClientRect().bottom;
  const by = run.getBoundingClientRect().bottom + 16 - floor;
  if (by > 0 && by < main.clientHeight) main.scrollBy({ top: by, behavior: "smooth" });
}

function RunView({ run, versions = [], onStop, onRegenerate }: { run: Run; versions?: Run[]; onStop: () => void; onRegenerate?: () => void }) {
  const [source, setSource] = useState<Run["sources"][number] | null>(null);
  const work = summariseWork(run);
  const status = runStatus(run);
  // The research engine's gates, run on the finished answer against the run's source register and the figures its tools returned.
  const gates = run.state !== "running" && run.tier && run.text.trim() ? runGates(run) : [];
  const openGates = gates.filter((g) => !g.pass);
  const stage = useStageOpen(run.state === "running");
  // Every specialist, shown as a card of key points once its workstream is finished.
  const lanes = run.laneOrder.map((id) => run.lanes[id]).filter(Boolean);
  const running = run.state === "running";
  const [promptOpen, setPromptOpen] = useState(false);
  const longPrompt = run.prompt.length > 110 || run.prompt.includes("\n");
  const [tab, setTab] = useState<"sum" | "spec" | "steps" | "src">("sum");
  // The full answer or a full section opens in a panel over the run instead of making the page longer.
  const [sheet, setSheet] = useState<{ title: string; text: string; visuals?: boolean } | null>(null);
  const shortAnswer = run.text.length <= SHORT_ANSWER;
  const points = shortAnswer ? [] : keyPoints(run.text, 5);
  const stepCount = runSteps(run).length;
  const elapsed = Math.round(((run.finishedAt ?? Date.now()) - run.startedAt) / 1000);
  // Which models answered this message (Haiku triage, Sonnet, Opus), from the run's usage events.
  const models = modelsOf([run]);
  // Text selected in this answer is offered as the memory item; otherwise the user types it.
  const saveToMemory = async () => {
    const sel = window.getSelection();
    const inRun = sel && sel.anchorNode && document.getElementById(`run-${run.id}`)?.contains(sel.anchorNode);
    const text = window.prompt("Save to project memory (a fact, decision or client context VOLT should always know)", inRun ? sel.toString().trim().slice(0, 600) : "")?.trim();
    if (!text) return;
    try {
      window.dispatchEvent(new CustomEvent("volt:project", { detail: await addMemory(text) }));
      toast("Saved to project memory");
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "error");
    }
  };
  // When a run finishes, bring its end into view above the pinned message box.
  const wasRunning = useRef(run.state === "running");
  useEffect(() => {
    if (wasRunning.current && run.state !== "running") setTimeout(() => scrollEndIntoView(run.id), 450);
    wasRunning.current = run.state === "running";
  }, [run.state, run.id]);
  const [, tick] = useState(0);
  useEffect(() => {
    if (run.state !== "running") return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [run.state]);

  return (
    <section className="run" id={`run-${run.id}`}>
      <div className="run-head">
        <span className={`status-pill ${status}`} role="status">
          <span className={`dot ${status === "working" ? "running" : status === "failed" ? "failed" : "done"}`} aria-hidden="true" />
          {RUN_STATUS_LABEL[status]}
        </span>
        <span className="micro">{run.title}</span>
        {run.version && versions.length > 1 && <span className="badge version-badge" title={run.version.feedback ? `Rerun after: ${run.version.feedback}` : "First version"}>v{run.version.n}</span>}
        <div className="prompt">
          <span className={promptOpen ? "" : "clamp"}>{run.prompt}</span>
          {longPrompt && (
            <button className="link-btn" aria-expanded={promptOpen} onClick={() => setPromptOpen((o) => !o)}>
              {promptOpen ? "Show less" : "Show more"}
            </button>
          )}
          {run.attachments?.length ? <div className="muted" style={{ fontSize: "var(--fs-3)", fontWeight: 400 }}>Attached: {run.attachments.join(", ")}</div> : null}
        </div>
        <span className="usage" title={models.length ? models.map((m) => `${modelName(m.model)}: ${m.tokens.toLocaleString()} tokens, est. ${cad(m.cost)}`).join("\n") : undefined}>
          {elapsed}s{run.mode === "demo" ? " · demo" : ""}
          {models.length > 0 && ` · ${modelsLine(models)} · est. ${cad(run.usage.cost ?? 0)}`}
        </span>
        {run.state === "running" && (
          <button className="btn sm" onClick={onStop}>
            Stop
          </button>
        )}
        {run.state !== "running" && run.text.trim() && (
          <button className="btn ghost sm" title="Save a key fact or decision from this answer to the project memory" onClick={() => void saveToMemory()}>
            Save to memory
          </button>
        )}
        {run.state !== "running" && run.text.trim() && (
          <DownloadMenu formats={["docx", "pptx", "xlsx", "md", "html", "slides", ...(run.tier ? (["zip"] as const) : [])]} build={(lanes) => runDeliverable(run, lanes)} option={run.laneOrder.length ? "Include specialist notes as an appendix" : undefined} />
        )}
      </div>
      <div className="run-body single">
        {(run.state === "running" || work.specialists > 0 || work.toolCalls > 0 || run.tier) && (
          <div className="work-strip" role="status">
            {run.state === "running" ? <span className="spinner" style={{ width: 12, height: 12 }} /> : <span className="dot done" />}
            <span className="work-text">{workLine(work, run.state === "running")}</span>
            {run.tier && (
              <span className={`work-evidence ${openGates.length ? "bad" : ""}`} title={openGates.length ? openGates.map((g) => `${g.id} ${g.name}: ${g.detail}`).join("\n") : "All evidence gates passed"}>
                {run.tier} · {run.sources.length} source{run.sources.length === 1 ? "" : "s"}
                {gates.length ? ` · ${gates.length - openGates.length}/${gates.length} gates` : ""}
              </span>
            )}
            <button className="btn ghost sm stage-toggle" aria-expanded={stage.open} onClick={stage.toggle}>
              {stage.open ? "Hide agents" : "Show agents"}
            </button>
          </div>
        )}
        {(stage.open || (running && lanes.length > 0)) && (
          <div className={`run-live${stage.open && running && lanes.length ? " split" : ""}`}>
            {stage.open && <ZoomPane label="Agent flow" className="as-zoom"><AgentStage run={run} gates={gates.length ? { passed: gates.length - openGates.length, total: gates.length } : undefined} /></ZoomPane>}
            {running && lanes.length > 0 && <SectionCards lanes={lanes} onOpen={(l) => setSheet({ title: l.name, text: l.text })} />}
          </div>
        )}
        {work.errors.length > 0 && (
          <div className="run-errors" role="alert">
            {work.errors.map((m, i) => (
              <div key={i}>{m}</div>
            ))}
          </div>
        )}
        {run.phases.length > 0 && (
          <div className="phases">
            {run.phases.map((p, i) => (
              <div key={i} className={`phase ${p?.state ?? ""}`}>
                {i + 1}. {p?.name}
              </div>
            ))}
          </div>
        )}
        {running ? (
          <p className="muted run-wait">
            <span className="spinner" /> {lanes.length ? "Rudra is writing the summary. It shows here when it is finished." : "Rudra is working. The answer shows here when it is finished."}
            {stepCount > 0 && ` · ${stepCount} steps`}
          </p>
        ) : (
          <>
            {(lanes.length > 0 || stepCount > 0 || run.sources.length > 0) && (
              <div className="run-tabs" role="tablist">
                <button role="tab" aria-selected={tab === "sum"} onClick={() => setTab("sum")}>Summary</button>
                {lanes.length > 0 && <button role="tab" aria-selected={tab === "spec"} onClick={() => setTab("spec")}>Specialists ({lanes.length})</button>}
                {stepCount > 0 && <button role="tab" aria-selected={tab === "steps"} onClick={() => setTab("steps")}>Timeline ({stepCount})</button>}
                {run.sources.length > 0 && <button role="tab" aria-selected={tab === "src"} onClick={() => setTab("src")}>Sources ({run.sources.length})</button>}
              </div>
            )}
            {tab === "sum" && (
              <>
                <div className="answer">
                  {shortAnswer ? (
                    run.text && <Markdown text={run.text} sources={run.sources} onCite={setSource} />
                  ) : (
                    <div className="key-points">
                      <div className="micro">Key points</div>
                      <ul>
                        {points.map((p, i) => (
                          <li key={i}>{p}</li>
                        ))}
                      </ul>
                      <button className="link-btn" onClick={() => setSheet({ title: "Full answer", text: run.text, visuals: true })}>
                        Read the full answer
                      </button>
                    </div>
                  )}
                </div>
                {shortAnswer && <RunVisuals run={run} />}
                <FileCards run={run} />
                {run.text.trim() && (
                  <div className="answer-foot">
                    <button className="btn ghost sm" onClick={() => void navigator.clipboard?.writeText(run.text).then(() => toast("Answer copied"), () => toast("Copy failed", "error"))}>
                      Copy
                    </button>
                    {onRegenerate && (
                      <button className="btn ghost sm" title="Send the same message again with the same scope" onClick={onRegenerate}>
                        Regenerate
                      </button>
                    )}
                  </div>
                )}
                {run.version && versions.length > 1 && <VersionHistory run={run} versions={versions} />}
              </>
            )}
            {tab === "spec" && <SectionCards lanes={lanes} wide onOpen={(l) => setSheet({ title: l.name, text: l.text })} />}
            {tab === "steps" && <RunTimeline steps={runSteps(run)} onRerun={onRegenerate} />}
            {tab === "src" && (
              <div className="source-chips" aria-label="Sources">
                {run.sources.map((src) => (
                  <button key={src.key} className="chip click" title={src.title} onClick={() => setSource(src)}>
                    {src.key} · {src.publisher || src.title.slice(0, 30)}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>
      {sheet && !source && (
        <>
          <div className="drawer-backdrop" onClick={() => setSheet(null)} />
          <div className="run-sheet" role="dialog" aria-label={sheet.title} onKeyDown={(e) => e.key === "Escape" && setSheet(null)}>
            <div className="drawer-head">
              <span className="micro">{sheet.title}</span>
              <button className="btn ghost sm" autoFocus onClick={() => setSheet(null)}>Close</button>
            </div>
            <Markdown text={sheet.text} sources={run.sources} onCite={setSource} />
            {sheet.visuals && <RunVisuals run={run} />}
          </div>
        </>
      )}
      {source && (
        <>
          <div className="drawer-backdrop" onClick={() => setSource(null)} />
          <aside className="drawer source-drawer" role="dialog" aria-label={`Source ${source.key}`} onKeyDown={(e) => e.key === "Escape" && setSource(null)}>
            <div className="drawer-head">
              <span className="micro">Source {source.key}</span>
              <button className="btn ghost sm" autoFocus onClick={() => setSource(null)}>Close</button>
            </div>
            <h2 className="page-title">{source.title}</h2>
            <dl className="source-meta">
              <dt>Publisher</dt><dd>{source.publisher || "Not given"}</dd>
              <dt>Date</dt><dd>{source.date || "Not given"}</dd>
              <dt>Type</dt><dd>{source.type}</dd>
              <dt>Authority</dt><dd>{source.authority} of 10</dd>
            </dl>
            {source.url && (
              <a className="btn" href={source.url} target="_blank" rel="noopener noreferrer">Open the source</a>
            )}
          </aside>
        </>
      )}
    </section>
  );
}

/**
 * The versions of the chat's deliverable, oldest first: each with the feedback that asked for it. Each version keeps its
 * own Download menu, so an earlier one stays downloadable; a click here scrolls to it.
 */
function VersionHistory({ run, versions }: { run: Run; versions: Run[] }) {
  return (
    <div className="version-history" aria-label="Versions of this deliverable">
      <span className="micro">Versions</span>
      <ol>
        {versions.map((v) => (
          <li key={v.id} className={v.id === run.id ? "current" : ""}>
            <button type="button" className="version-link" disabled={v.id === run.id} onClick={() => document.getElementById(`run-${v.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}>
              v{v.version!.n}
            </button>
            <span className="version-what">{v.version!.feedback ? v.version!.feedback : "First answer"}</span>
            <span className="muted version-when">{new Date(v.startedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

const STAGE_PREF = "volt.agentStage";

/**
 * Whether the Agent Stage shows under a run: open while the run works (unless the user hid it, which is remembered),
 * folded 2.5 s after it finishes, and closed for runs loaded from history until the user opens it.
 */
function useStageOpen(running: boolean): { open: boolean; toggle: () => void } {
  const pref = () => {
    try {
      return localStorage.getItem(STAGE_PREF) !== "off";
    } catch {
      return true;
    }
  };
  const [open, setOpen] = useState(() => running && pref());
  const wasRunning = useRef(running);
  useEffect(() => {
    if (running) {
      wasRunning.current = true;
      return;
    }
    if (!wasRunning.current) return;
    const t = setTimeout(() => {
      wasRunning.current = false;
      setOpen(false);
    }, 2500);
    return () => clearTimeout(t);
  }, [running]);
  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (running)
      try {
        localStorage.setItem(STAGE_PREF, next ? "on" : "off");
      } catch {
        /* storage blocked: the choice lasts for this run only */
      }
  };
  return { open, toggle };
}

/** What the run did: each specialist and each tool call, in order. */
function runSteps(run: Run) {
  const lanes = run.laneOrder.map((id) => run.lanes[id]).filter(Boolean);
  return [
    ...run.activity.filter((a) => a.kind !== "status").map((a) => ({ id: a.id, who: "Lead", text: a.text, detail: a.detail, bad: !!a.isError, pending: !!a.pending })),
    ...lanes.flatMap((l) => [
      { id: l.id, who: l.name, text: l.state === "running" ? "working" : l.state === "failed" ? "failed" : "finished its workstream", detail: l.brief, bad: l.state === "failed", pending: l.state === "running" },
      ...l.activity.filter((a) => a.kind === "tool" || a.isError).map((a) => ({ id: `${l.id}:${a.id}`, who: l.name, text: a.text, detail: a.detail, bad: !!a.isError, pending: !!a.pending })),
    ]),
  ];
}

const CARD_COLORS = ["#ff9e2c", "#2dd4bf", "#60a5fa", "#7c90e8"];

/** One card per specialist: three key points cut from its own section (no model call), the full text a click away. */
function SectionCards({ lanes, onOpen, wide }: { lanes: Lane[]; onOpen: (l: Lane) => void; wide?: boolean }) {
  return (
    <div className={`section-cards${wide ? " wide" : ""}`}>
      {lanes.map((l, i) => {
        const pts = l.state === "done" ? keyPoints(l.text, 3) : [];
        return (
          <div key={l.id} className={`section-card ${l.state}`} style={{ ["--c" as string]: CARD_COLORS[i % CARD_COLORS.length] }}>
            <b>
              <i aria-hidden="true" />
              {l.name}
            </b>
            <ul>
              {l.state === "running" ? <li>Still working</li> : l.state === "failed" ? <li>Failed</li> : pts.length ? pts.map((p, k) => <li key={k}>{p}</li>) : <li>No notes</li>}
            </ul>
            {l.state === "done" && l.text.trim() && (
              <button className="link-btn" onClick={() => onOpen(l)}>
                Read full section
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** "Consulting 3 of 6 specialists: Oracle GL, SAP FI" while running; "Consulted 6 specialists · 4 tool calls" when done. */
function workLine(w: ReturnType<typeof summariseWork>, running: boolean): string {
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const parts: string[] = [];
  if (w.specialists > 0) {
    if (running) {
      const names = w.working.slice(0, 2).join(", ") + (w.working.length > 2 ? ` +${w.working.length - 2}` : "");
      parts.push(w.working.length > 0 ? `Consulting ${w.finished} of ${plural(w.specialists, "specialist")} done: ${names}` : `Consulted ${plural(w.specialists, "specialist")}, writing up`);
    } else {
      parts.push(`Consulted ${plural(w.specialists, "specialist")}`);
    }
  }
  if (w.toolCalls > 0) parts.push(plural(w.toolCalls, "tool call"));
  if (w.failed > 0) parts.push(`${w.failed} failed`);
  return parts.join(" · ") || (running ? "Working" : "Answered directly");
}
