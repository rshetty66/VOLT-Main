import { useEffect, useRef, useState } from "react";
import type { CatalogResponse, RunKind, RunRequest } from "../../shared/events";

type Workflow = CatalogResponse["workflows"][number];

/** Vendor product names and file paths are kept off the screen (client-safe rule); the workflow id is unchanged. */
const SCREEN_NAMES: [RegExp, string][] = [
  [/\bSAP Bank Analyzer\b/g, "Bank analytics subledger"],
  [/\bSAP (?:FPSL|Financial Products Subledger)\b/g, "Financial products subledger"],
  [/\bSAP Concur\b/g, "Travel and expense platform"],
  [/\b(?:SAP|Oracle|Workday|PeopleSoft|NetSuite|Anaplan|OneStream|BlackLine|Murex|Temenos|Kyriba|Coupa|Ariba)\s+/g, ""],
  [/\s*Method source:\s*\S+\.md\.?/g, ""],
  [/\s*\S+\/[\w./-]+\.(?:md|json|ts|py)\b/g, ""],
];
export function screenName(text: string): string {
  return SCREEN_NAMES.reduce((t, [re, to]) => t.replace(re, to), text).trim();
}


interface Props {
  catalog: CatalogResponse;
  live?: boolean;
  onLaunch: (req: RunRequest, title: string, kind: RunKind) => void;
  onOpenAgent: (id: string) => void;
}

/** The four playbook stages on the board-ready Playbooks screen (spec 2026-12-11, screen 7). Presentation only. */
export const PLAYBOOK_GROUPS = [
  { id: "diagnose", label: "Diagnose", say: "Find where value is lost", color: "#38bdf8" },
  { id: "design", label: "Design", say: "Shape the target state", color: "#a78bfa" },
  { id: "build", label: "Build", say: "Configure, migrate, test", color: "#f5c542" },
  { id: "run", label: "Run", say: "Operate, report, realise value", color: "#4ade80" },
] as const;
export type PlaybookGroup = (typeof PLAYBOOK_GROUPS)[number]["id"];

const GROUP_OF: Record<string, PlaybookGroup> = {
  "ma-due-diligence": "diagnose", "finance-assessment": "diagnose", "competitive-intel": "diagnose",
  "close-optimization": "diagnose", "lifecycle-mobilize": "diagnose", "lifecycle-assess": "diagnose",
  "ma-finance-transformation": "design", "job-architecture-design": "design", "lifecycle-select": "design",
  "lifecycle-design": "design", "epm-specialty-planning": "design", "program-lifecycle": "design",
  "sap-bank-analyzer": "build", "sap-fpsl": "build", "sap-concur": "build", "source-to-pay": "build",
  "lifecycle-build": "build", "lifecycle-data-cutover": "build", "platform-dev-sprint": "build", "intelligent-payables": "build",
  "pillar-3-disclosure": "run", "bcar-capital-reporting": "run", "payroll-to-gl": "run", "hire-to-retire": "run",
  "consulting-ops": "run", "client-deliverable": "run", "lifecycle-adopt": "run", "lifecycle-value": "run",
};
/** A playbook's stage. A new playbook the map does not know yet shows under Build until it is placed. */
export const playbookGroup = (id: string): PlaybookGroup => GROUP_OF[id] ?? "build";

/** The outcome line: the description up to its first dash, colon or full stop. The full text is on hover. */
export function playbookOutcome(description: string): string {
  const d = screenName(description);
  let cut = d.split(/\s+[—–]\s+|:\s|\.\s/)[0].replace(/\.$/, "").trim();
  // Never leave a bracket open: drop an unfinished "(…" aside.
  if ((cut.match(/\(/g) ?? []).length > (cut.match(/\)/g) ?? []).length) cut = cut.slice(0, cut.lastIndexOf("(")).replace(/[\s,;]+$/, "");
  return cut || d;
}

export const playbookAgents = (w: Workflow) => new Set(w.phases.flatMap((p) => p.agents)).size;

export function playbooksHeadline(workflows: Workflow[]): string {
  const n = (g: PlaybookGroup) => workflows.filter((w) => playbookGroup(w.id) === g).length;
  return `${workflows.length} playbooks in 4 stages: ${n("diagnose")} diagnose, ${n("design")} design, ${n("build")} build, ${n("run")} run.`;
}

export function Workflows({ catalog, live, onLaunch, onOpenAgent }: Props & {projectId?:string}) {
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<Workflow | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [stage, setStage] = useState<PlaybookGroup>("diagnose");
  const filtered = catalog.workflows.filter((w) => `${w.name} ${w.description} ${w.id}`.toLowerCase().includes(q.toLowerCase()));
  const list = q ? filtered : filtered.filter((w) => playbookGroup(w.id) === stage);

  if (selected) return <WorkflowLauncher catalog={catalog} live={live} wf={selected} onBack={() => setSelected(null)} onLaunch={onLaunch} onOpenAgent={onOpenAgent} backLabel="All playbooks" />;

  return (
    <div className="pbk bd">
      <header className="bd-head pbk-head">
        <div>
          <p className="bd-eyebrow">Workspace · Playbooks</p>
          <h1 className="bd-headline">{playbooksHeadline(catalog.workflows)}</h1>
          <p className="bd-caption">Phases run in order; agents within a phase work in parallel and Rudra writes the final deliverable.</p>
        </div>
        <input className="input" aria-label="Filter playbooks" placeholder="Filter playbooks" value={q} onChange={(e) => setQ(e.target.value)} />
      </header>
      <nav className="pbk-stages" aria-label="Playbook stages">
        {PLAYBOOK_GROUPS.map((g, i) => {
          const n = catalog.workflows.filter((w) => playbookGroup(w.id) === g.id).length;
          const on = !q && stage === g.id;
          return (
            <button key={g.id} type="button" className={`pbk-stage${on ? " on" : ""}`} style={{ ["--c" as string]: g.color }} aria-pressed={on} onClick={() => { setStage(g.id); setQ(""); }}>
              <small>Stage {i + 1}</small>
              <b><i aria-hidden="true" />{g.label} <span className="bd-num">{n}</span></b>
              <span>{g.say}</span>
            </button>
          );
        })}
      </nav>
      {q && <p className="bd-caption pbk-cap">{list.length} of {catalog.workflows.length} playbooks match "{q}" across all stages.</p>}
      {!list.length && <div className="bd-empty"><b>No playbook matches "{q}".</b><p>Try a process or outcome, such as close, capital or payroll.</p></div>}
      <div className="pbk-grid">
        {list.map((w) => {
          const g = PLAYBOOK_GROUPS.find((x) => x.id === playbookGroup(w.id))!;
          return (
            <article key={w.id} className={`pbk-card${open === w.id ? " open" : ""}`} style={{ ["--c" as string]: g.color }} title={screenName(w.description)}>
              <h3><i aria-hidden="true" title={g.label} />{screenName(w.name)}</h3>
              <p>{playbookOutcome(w.description)}</p>
              <div className="pbk-meta">
                <button type="button" className="pbk-ph" aria-expanded={open === w.id} onClick={() => setOpen(open === w.id ? null : w.id)}>
                  {w.phases.length} phases <span aria-hidden="true">{open === w.id ? "▾" : "▸"}</span>
                </button>
                <span>{playbookAgents(w)} agents</span>
                <button type="button" className="bd-btn pbk-start" onClick={() => setSelected(w)} aria-label={`Start ${screenName(w.name)}`}>Start</button>
              </div>
              {open === w.id && (
                <ol className="pbk-phases">
                  {w.phases.map((p, i) => <li key={i}>{screenName(p.name)}</li>)}
                </ol>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}

type ReadyPreview = { kind: "optimized" | "original"; text: string };
type Preview = ReadyPreview | { kind: "loading" | "error" };

export async function prepareWorkflowPreview(prompt: string, workflowId: string, live: boolean, signal: AbortSignal): Promise<ReadyPreview> {
  if (!live) return { kind: "original", text: prompt };
  const response = await fetch("/api/optimize", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt, workflowId }),
    signal,
  });
  if (!response.ok) throw new Error("Workflow prompt optimization failed.");
  const result = await response.json();
  if (result?.demo === true && result.optimized === null) return { kind: "original", text: prompt };
  if (typeof result?.optimized?.prompt !== "string" || !result.optimized.prompt.trim()) throw new Error("No optimized prompt returned.");
  return { kind: "optimized", text: result.optimized.prompt };
}

type LauncherProps = Props & { wf: Workflow; onBack: () => void; initialPrompt?: string; backLabel?: string };

export function WorkflowLauncher({ catalog, live = catalog.mode === "live", wf, onBack, onLaunch, onOpenAgent, initialPrompt = "", backLabel = "All workflows" }: LauncherProps) {
  const [prompt, setPrompt] = useState(initialPrompt);
  const [preview, setPreview] = useState<Preview | null>(null);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const cancel = () => {
    pending.current?.abort();
    pending.current = null;
    setPreview(null);
  };
  const review = async () => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setPreview({ kind: "loading" });
    try {
      const ready = await prepareWorkflowPreview(prompt, wf.id, live, controller.signal);
      if (!controller.signal.aborted) setPreview(ready);
    } catch {
      if (!controller.signal.aborted) setPreview({ kind: "error" });
    } finally {
      if (pending.current === controller) pending.current = null;
    }
  };
  const name = (id: string) => catalog.agents.find((a) => a.id === id);
  const agentCalls = wf.phases.reduce((n, p) => n + p.agents.length, 0);

  return (
    <div className="stack" style={{ maxWidth: 900 }}>
      <button className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={onBack}>
        ← {backLabel}
      </button>
      <div>
        <h1 className="page-title">
          {wf.icon} {screenName(wf.name)}
        </h1>
        <p className="page-sub">{screenName(wf.description)}</p>
      </div>

      <div className="card">
        <div className="micro" style={{ marginBottom: 10 }}>
          Execution plan · {agentCalls} agent runs + Rudra synthesis
        </div>
        <div className="stack" style={{ gap: 10 }}>
          {wf.phases.map((p, i) => (
            <div key={i} className="row" style={{ alignItems: "flex-start" }}>
              <span className="chip" style={{ minWidth: 150 }}>
                {i + 1}. {screenName(p.name)}
              </span>
              <div className="row">
                {p.agents.map((a) => (
                  <button type="button" key={a} className="chip click" onClick={() => onOpenAgent(a)}>
                    {name(a)?.icon} {name(a)?.name ?? a}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="card stack">
        {!preview ? <>
          <label className="stack" style={{ gap: 6 }}>
            <span className="body">Client situation and request</span>
            <textarea className="textarea" rows={5} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Client, industry, scale, platforms, pain points, what the deliverable must answer…" />
          </label>
          <div className="row" style={{ justifyContent: "flex-end" }}>
            <button type="button" className="btn primary" disabled={!prompt.trim()} onClick={review}>Review workflow prompt</button>
          </div>
        </> : <>
          <div className="micro">Workflow prompt preview</div>
          {preview.kind === "loading" && <div role="status">Preparing the prompt for {wf.name}…</div>}
          {preview.kind === "error" && <div role="alert">The optimizer could not prepare a prompt. Nothing has launched.</div>}
          {"text" in preview && <label className="stack" style={{ gap: 6 }}>
            <span className="body">{preview.kind === "original" ? "Original prompt" : "Optimized prompt"} · review and edit before launching</span>
            <textarea className="textarea" rows={12} value={preview.text} onChange={(e) => setPreview({ ...preview, text: e.target.value })} />
          </label>}
          <div className="row" style={{ justifyContent: "flex-end" }}>
            <button type="button" className="btn" onClick={cancel}>Cancel</button>
            {preview.kind === "error" && <button type="button" className="btn" onClick={review}>Retry optimizer</button>}
            {(preview.kind === "error" || preview.kind === "optimized") && <button type="button" className="btn" onClick={() => setPreview({ kind: "original", text: prompt })}>Review original instead</button>}
            {"text" in preview && <button type="button" className="btn primary" disabled={!preview.text.trim()}
              onClick={() => onLaunch({ prompt: preview.text, workflowId: wf.id }, `${wf.icon} ${wf.name}`, "workflow")}>Confirm and launch workflow</button>}
          </div>
        </>}
      </div>
    </div>
  );
}
