import { useEffect, useMemo, useState } from "react";
import { GROUPS, GROUP_HINT, NO_EXTRAS, QUESTION_SETS, answersFrom, assemblePrompt, defaultTailored, setFor, type Answers, type Extras, type QuestionType, type Tailored } from "../../shared/questionSets";
import { BLUEPRINT, FINANCE_AGENTS, blueprintBlock, isBlueprintAsk } from "../../shared/blueprint";
import { listUploads, type UploadMeta } from "../api";
import { Icon } from "./Icon";

interface Props {
  original: string;
  tailored: Tailored;
  /** Files attached to this request; the "Anything to add?" step can add more. */
  files: string[];
  reading: boolean;
  onAttach: () => void;
  disabled: boolean;
  /** Sends the final prompt, with the knowledge base choice made on this screen. */
  onSend: (text: string, opts: { knowledge: boolean; web: boolean }) => void;
  onSendOriginal: () => void;
  onCancel: () => void;
}

const TAG = { question: ["from question", "pr2-tq"], default: ["default", "pr2-td"], yours: ["yours", "pr2-ty"], skipped: ["skipped", "pr2-ts"] } as const;

/**
 * Prompt optimizer v2 (v2, 2026-11-29): questions tailored to the type of question, each pre-filled with an example
 * from the question or a default that can be kept, overridden, reset or skipped; an "Anything to add?" step for files,
 * pasted context and sources (knowledge base off unless turned on); and the prompt, rebuilt live as it will be sent.
 * The Intelligence Brain tab (Accounting Rule Engine Blueprint) is unchanged.
 */
export function PromptReview({ original, tailored: first, files, reading, onAttach, disabled, onSend, onSendOriginal, onCancel }: Props) {
  const [tailored, setTailored] = useState(first);
  const [answers, setAnswers] = useState<Answers>(() => answersFrom(first));
  const [extras, setExtras] = useState<Extras>(NO_EXTRAS);
  const [kb, setKb] = useState<UploadMeta[] | null>(null);
  const [edited, setEdited] = useState<string | null>(null);
  const [view, setView] = useState<"form" | "text" | "blueprint">(() => (isBlueprintAsk(original) ? "blueprint" : "form"));
  const [bpOn, setBpOn] = useState(view === "blueprint");
  const [bp, setBp] = useState<Record<number, string>>({});
  const [bpSkipped, setBpSkipped] = useState<Set<string>>(new Set());
  const [team, setTeam] = useState<string[]>(() => FINANCE_AGENTS.map((a) => a.id));
  const set = setFor(tailored.type);
  const ex = { ...extras, files };
  const assembled = useMemo(() => assemblePrompt({ original, tailored, answers, extras: ex }), [original, tailored, answers, extras, files]);
  const text = edited ?? assembled;
  const bpAnswered = Object.values(bp).filter((a) => a.trim()).length;
  const bpTotal = BLUEPRINT.reduce((n, b) => n + b.questions.length, 0);
  const finalText = bpOn ? `${text.trim()}\n\n${blueprintBlock(bp, bpSkipped, files, team)}` : text;

  useEffect(() => {
    if (extras.knowledge && !kb) void listUploads().then(setKb).catch(() => setKb([]));
  }, [extras.knowledge, kb]);

  const switchType = (type: QuestionType) => {
    const t = type === first.type ? first : defaultTailored(type);
    setTailored(t);
    setAnswers(answersFrom(t));
    setEdited(null);
  };
  const reset = () => { setAnswers(answersFrom(tailored)); setEdited(null); };
  const edit = (id: string, value: string) => {
    const e = tailored.examples[id];
    setAnswers((a) => ({ ...a, [id]: { value, source: e && value === e.value ? e.source : "yours" } }));
  };
  const skip = (id: string) => setAnswers((a) => ({ ...a, [id]: { ...a[id], skipped: !a[id]?.skipped } }));
  const undo = (id: string) => {
    const e = tailored.examples[id] ?? { value: set.questions.find((x) => x.id === id)?.example ?? "", source: "default" as const };
    setAnswers((a) => ({ ...a, [id]: { value: e.value, source: e.source } }));
  };
  const all = Object.values(answers);
  const changed = all.filter((a) => !a.skipped && a.source === "yours").length;
  const skipped = all.filter((a) => a.skipped).length;
  const toggleBp = (id: string) => setBpSkipped((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className="card optimize-card pr" role="region" aria-label="Review your prompt">
      <div className="pr-head">
        <span className="pr-badge" aria-hidden="true"><Icon name="spark" size={16} /></span>
        <div className="pr-ask">
          <div className="micro">Your question</div>
          <div className="pr2-orig">{original}</div>
        </div>
        <label className="pr2-type">
          <span className="micro">Tailored for</span>
          <select className="input" value={tailored.type} onChange={(e) => switchType(e.target.value as QuestionType)} aria-label="Question type">
            {QUESTION_SETS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
        <div className="pr-mode" role="radiogroup" aria-label="View">
          <button type="button" role="radio" aria-checked={view === "form"} className={`chip click intake-chip${view === "form" ? " on" : ""}`} onClick={() => setView("form")}>Questions</button>
          <button type="button" role="radio" aria-checked={view === "blueprint"} className={`chip click intake-chip${view === "blueprint" ? " on" : ""}`} onClick={() => { setView("blueprint"); setBpOn(true); }}><Icon name="spark" size={12} /> Intelligence Brain</button>
          <button type="button" role="radio" aria-checked={view === "text"} className={`chip click intake-chip${view === "text" ? " on" : ""}`} onClick={() => setView("text")}>Edit as text</button>
        </div>
      </div>

      {view === "blueprint" ? (
        <>
          <div className="row pr-bp-bar">
            <span className="muted pr-note">Intelligence Brain · Accounting Rule Engine Blueprint · {bpAnswered} of {bpTotal} answered · {team.length} agents. Blanks go as [to confirm], never invented; attached files can stand in for a section.</span>
            <button type="button" className="btn ghost sm" disabled={bpSkipped.size === 0} onClick={() => setBpSkipped(new Set())}>Select all</button>
            <button type="button" className="btn ghost sm" onClick={() => setBpSkipped(new Set(BLUEPRINT.filter((b) => b.optional).map((b) => b.id)))}>Skip optional</button>
            <button type="button" className="btn ghost sm" onClick={() => { setBpOn(false); setView("form"); }}>Leave out</button>
          </div>
          <div className="pr-grid">
            <div className="pr-field wide">
              <div className="pr-label">
                <span className="pr-num"><Icon name="agents" size={10} /></span>
                <b>Agent team</b>
                <span className="pr-hint">VOLT finance agents · deep research narrative on how they run the engine</span>
                <button type="button" className="btn ghost sm" onClick={() => setTeam(team.length === FINANCE_AGENTS.length ? [] : FINANCE_AGENTS.map((a) => a.id))}>{team.length === FINANCE_AGENTS.length ? "Clear" : "Select all"}</button>
              </div>
              <div className="intake-chips pr-chips">
                {FINANCE_AGENTS.map((a) => {
                  const on = team.includes(a.id);
                  return <button key={a.id} type="button" role="checkbox" aria-checked={on} title={`${a.role} (VOLT: ${a.volt})`} className={`chip click intake-chip${on ? " on" : ""}`} onClick={() => setTeam(on ? team.filter((t) => t !== a.id) : [...team, a.id])}>{a.name}</button>;
                })}
              </div>
            </div>
            {BLUEPRINT.map((b) => {
              const off = bpSkipped.has(b.id);
              const done = b.questions.filter((x) => bp[x.n]?.trim()).length;
              return (
                <div key={b.id} className={`pr-field${off ? " off" : ""}`}>
                  <div className="pr-label">
                    <span className="pr-num">{b.id}</span>
                    <b>{b.title}</b>
                    <span className="pr-hint">{b.optional ? "optional · " : ""}{done}/{b.questions.length}</span>
                    <button type="button" className="btn ghost sm" aria-label={`${off ? "Answer" : "Skip"}: ${b.title}`} onClick={() => toggleBp(b.id)}>{off ? "Undo" : "Skip"}</button>
                  </div>
                  {off ? <div className="muted pr-skipped">Skipped. Labelled defaults or [to confirm] are used.</div> : b.questions.map((x) => (
                    <label key={x.n} className="pr-q">
                      <span>{x.n}. {x.q}</span>
                      <input className="input" value={bp[x.n] ?? ""} placeholder={`[${x.field}]`} onChange={(e) => setBp((a) => ({ ...a, [x.n]: e.target.value }))} />
                    </label>
                  ))}
                </div>
              );
            })}
          </div>
        </>
      ) : view === "text" ? (
        <textarea className="textarea pr-plain" aria-label="Optimized prompt" value={text} onChange={(e) => setEdited(e.target.value)} />
      ) : (
        <div className="pr2-body">
          <div className="pr2-qs">
            {GROUPS.map((g) => {
              const qs = set.questions.filter((x) => x.group === g);
              if (!qs.length) return null;
              return (
                <div key={g} className="pr2-group">
                  <div className="pr2-cat"><b>{g}</b><span>{GROUP_HINT[g]} · {qs.length}</span></div>
                  {qs.map((x) => {
                    const a = answers[x.id];
                    const [tag, cls] = TAG[a?.skipped ? "skipped" : a?.source ?? "default"];
                    return (
                      <div key={x.id} className={`pr2-q${a?.skipped ? " off" : ""}`}>
                        <label htmlFor={`pr2-${x.id}`}>{x.label}</label>
                        <input id={`pr2-${x.id}`} className="input" value={a?.value ?? ""} disabled={a?.skipped} onChange={(e) => edit(x.id, e.target.value)} />
                        <span className={`pr2-tag ${cls}`}>{tag}</span>
                        <button type="button" className="btn ghost sm icon" title="Back to the example" aria-label={`Reset: ${x.label}`} onClick={() => undo(x.id)}>&#8634;</button>
                        <button type="button" className="btn ghost sm" aria-label={`${a?.skipped ? "Undo skip" : "Skip"}: ${x.label}`} onClick={() => skip(x.id)}>{a?.skipped ? "Undo" : "Skip"}</button>
                      </div>
                    );
                  })}
                </div>
              );
            })}
            <div className="pr2-group">
              <div className="pr2-cat"><b>Anything to add?</b><span>files, context, sources</span></div>
              <div className="pr2-add">
                <div className="row">
                  <button type="button" className="btn sm" onClick={onAttach}><Icon name="clip" size={12} /> Attach files</button>
                  <span className="muted pr-note">{reading ? "Reading..." : files.length ? files.join(", ") : "No files attached"}</span>
                </div>
                <textarea className="textarea pr2-ctx" aria-label="Extra context" placeholder="Paste any extra context: background, a client email, numbers you have, things to avoid" value={extras.context} onChange={(e) => setExtras({ ...extras, context: e.target.value })} />
                <div className="row">
                  <label className="pr2-sw"><input type="checkbox" checked={extras.web} onChange={(e) => setExtras({ ...extras, web: e.target.checked })} /> Web search (cited)</label>
                  <label className="pr2-sw"><input type="checkbox" checked={extras.knowledge} onChange={(e) => setExtras({ ...extras, knowledge: e.target.checked, kbItems: [] })} /> Use knowledge base</label>
                  <span className="muted pr-note">{extras.knowledge ? "On: pick items, or none to search the whole knowledge base" : "Off: VOLT does not use knowledge base documents"}</span>
                </div>
                {extras.knowledge && (
                  <div className="intake-chips pr-chips">
                    {kb === null ? <span className="muted pr-note">Loading...</span> : kb.length === 0 ? <span className="muted pr-note">This project's knowledge base is empty.</span> : kb.slice(0, 24).map((u) => {
                      const on = extras.kbItems.includes(u.name);
                      return <button key={u.id} type="button" role="checkbox" aria-checked={on} className={`chip click intake-chip${on ? " on" : ""}`} onClick={() => setExtras({ ...extras, kbItems: on ? extras.kbItems.filter((n) => n !== u.name) : [...extras.kbItems, u.name] })}>{u.name}</button>;
                    })}
                  </div>
                )}
              </div>
            </div>
            <div className="muted pr2-auto">VOLT adds without asking: the expert ({set.persona}), {set.covers.length} questions the answer must cover, guardrails and {set.checks.length} verifier checks. All shown in the prompt.</div>
          </div>
          <div className="pr2-pv">
            <div className="row pr2-pvh"><span className="micro">Optimized prompt · live</span>{edited !== null && <span className="muted pr-note">Edited as text; changes above no longer apply</span>}</div>
            <pre className="pr2-text" aria-live="polite">{text}</pre>
          </div>
        </div>
      )}

      <div className="row pr-foot">
        <span className="muted pr-note">
          {view !== "blueprint" ? `${set.questions.length} questions · ${changed} changed · ${skipped} skipped · examples are used for anything you leave · ` : ""}
          {bpOn ? `Intelligence Brain on (${bpAnswered}/${bpTotal}, ${team.length} agents) · ` : ""}Nothing runs until you send.
        </span>
        <button className="btn ghost" onClick={reset}>Reset examples</button>
        <button className="btn ghost" onClick={onCancel}>Cancel</button>
        <button className="btn" disabled={disabled} onClick={onSendOriginal}>Skip all, send my original</button>
        <button className="btn primary" disabled={disabled || !text.trim()} onClick={() => onSend(finalText, { knowledge: extras.knowledge, web: extras.web })}><Icon name="send" size={14} /> Send prompt</button>
      </div>
    </div>
  );
}
