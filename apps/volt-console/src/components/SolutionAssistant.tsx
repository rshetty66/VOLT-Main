/** The VOLT assistant as a docked sidebar for the Solution Architect screen. It reuses the console's
 * finance scenario chat (`/api/finance-model/chat`) and grounds every turn with an attachment holding
 * exactly what is on screen - products, stages, the GL trace, the KPI catalog - so the assistant answers
 * about the loaded model instead of making figures up. Redesigned as a task copilot: a grounded-in line
 * states what it can see, and grouped capability chips (explain, drill down, challenge, draft) put the
 * screen's own questions one click away. The conversation downloads like a console chat. */
import { useEffect, useRef, useState } from "react";
import { REFERENCE_MODEL } from "../../shared/financeReference";
import type { ChatChart, ChatTable } from "../../shared/financeChat";
import { type Deliverable } from "../exports";
import { DownloadMenu } from "./DownloadMenu";
import { HBars } from "./SolutionVisuals";

export interface AssistantCtx { text: string; /** One line on what the sidebar is grounded in right now. */ summary?: string }
/** A group of ready-made prompts for the current screen state: what the assistant is for, not filler. */
export interface AssistantSuggestions { group: string; items: string[] }
interface Turn { role: "user" | "assistant"; text: string; demo?: boolean; table?: ChatTable; chart?: ChatChart }

/** The conversation as a deliverable: each user question becomes a heading, each answer its body,
 * tables render as markdown tables - the same export path a console chat run takes. */
export function transcriptDeliverable(turns: Turn[]): Deliverable {
  const first = turns.find((t) => t.role === "user")?.text ?? "VOLT assistant conversation";
  const md = turns.map((t) => {
    if (t.role === "user") return `## ${t.text}`;
    const table = t.table
      ? "\n\n" + [`| ${t.table.columns.join(" | ")} |`, `| ${t.table.columns.map(() => "---").join(" | ")} |`,
                   ...t.table.rows.map((row) => `| ${row.join(" | ")} |`)].join("\n")
      : "";
    const chart = t.chart ? `\n\n*${t.chart.title}: ${t.chart.items.map((it) => `${it.label} ${it.value.toLocaleString("en-US")}`).join(", ")}*` : "";
    return `${t.text}${table}${chart}`;
  }).join("\n\n");
  return {
    title: `VOLT assistant - ${first.length > 60 ? first.slice(0, 57) + "..." : first}`,
    subtitle: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
    markdown: md,
  };
}

/** The sidebar. `ctx` changes when the screen's focus changes; `askNow` seeds a question and sends it;
 * `suggestions` are the screen's own one-click questions, grouped by what you are trying to do.
 * `onGripDown`/`onToggleWide` let the screen make the column resizable - drag the left grip toward a
 * split screen, double-click the grip or use Expand to jump to about half the screen and back. */
export function SolutionAssistant({ ctx, askNow, suggestions = [], onClose, onGripDown, onToggleWide, wide = false }: {
  ctx: AssistantCtx; askNow: string | null; suggestions?: AssistantSuggestions[]; onClose: () => void;
  onGripDown?: (e: import("react").PointerEvent) => void; onToggleWide?: () => void; wide?: boolean;
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const sentRef = useRef<string | null>(null);

  // Only the last few turns go back to the model: the screen's attachment carries the grounding,
  // so a long tail of earlier chat adds tokens, not accuracy.
  const VISIBLE = 6;
  const HISTORY_CAP = 8;

  const send = async (msg: string) => {
    const q = msg.trim();
    if (!q || busy) return;
    setBusy(true);
    setError("");
    setOpenGroup(null);
    const history = turns.slice(-HISTORY_CAP).map((t) => ({ role: t.role, text: t.text }));
    setTurns((ts) => [...ts, { role: "user", text: q }]);
    setText("");
    try {
      const r = await fetch("/api/finance-model/chat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: REFERENCE_MODEL, history, message: q,
          attachments: [{ name: "solution-architect-context.md", text: ctx.text }] }),
      });
      const body = (await r.json().catch(() => ({}))) as { bullets?: string[]; error?: string; demo?: boolean; table?: ChatTable; chart?: ChatChart };
      if (!r.ok || body.error) throw new Error(body.error ?? `the assistant failed (${r.status})`);
      setTurns((ts) => [...ts, { role: "assistant", text: (body.bullets ?? []).map((b) => `- ${b}`).join("\n") || "(no answer)", demo: body.demo, table: body.table, chart: body.chart }]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setTurns((ts) => ts.filter((t, i) => !(i === ts.length - 1 && t.role === "user" && t.text === q)));
      setText(q);
    } finally {
      setBusy(false);
    }
  };

  // A drilldown click seeds and sends its question once.
  useEffect(() => {
    if (askNow && askNow !== sentRef.current) {
      sentRef.current = askNow;
      void send(askNow);
    }
  }, [askNow]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { boxRef.current?.scrollTo({ top: boxRef.current.scrollHeight }); }, [turns, busy]);

  return (
    <aside className="fv-chat" aria-label="VOLT assistant" style={{ height: "auto", minHeight: 0, fontSize: 12, position: "relative" }}>
      {onGripDown && (
        <div role="separator" aria-orientation="vertical" aria-label="Drag to widen the assistant"
             title="Drag to widen the assistant - double-click to jump back to the default width"
             onPointerDown={onGripDown}
             onDoubleClick={onToggleWide}
             style={{ position: "absolute", top: 0, bottom: 0, left: -9, width: 12, cursor: "col-resize",
                      touchAction: "none", zIndex: 6 }} />
      )}
      <div className="fv-msgs" ref={boxRef}>
        <div className="fv-h">
          <span>VOLT assistant</span>
          {turns.length > 0 && (
            <DownloadMenu label="Download" formats={["md", "docx", "html", "slides"]}
                          build={() => transcriptDeliverable(turns)} />
          )}
          <button className="fv-refresh" disabled={busy || turns.length === 0} title="Start a new chat: clears this conversation"
                  onClick={() => { setTurns([]); setShowAll(false); }}>New chat</button>
          {onToggleWide && (
            <button className="fv-refresh" onClick={onToggleWide}
                    title={wide ? "Back to the default sidebar width" : "Widen the assistant to about half the screen"}>
              {wide ? "Shrink" : "Expand"}
            </button>
          )}
          <button className="fv-refresh" onClick={onClose} title="Collapse the sidebar">Hide</button>
        </div>
        {ctx.summary && (
          <div className="micro muted" style={{ fontSize: 9.5, margin: "4px 0 2px", padding: "4px 8px", border: "1px solid var(--line)", borderRadius: 8, background: "rgba(255,255,255,0.02)" }}>
            grounded in: {ctx.summary}
          </div>
        )}
        {/* How to use it: the screen's own questions, grouped by intent. One click sends. */}
        {suggestions.length > 0 && (
          <div style={{ margin: "6px 0 2px" }}>
            <div className="micro muted" style={{ fontSize: 9, letterSpacing: 0.8, textTransform: "uppercase" }}>ways to use it</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 4 }}>
              {suggestions.map((g) => (
                <button key={g.group} className={`chip click${openGroup === g.group ? " on" : ""}`}
                        aria-expanded={openGroup === g.group}
                        onClick={() => setOpenGroup(openGroup === g.group ? null : g.group)}
                        title={g.items[0]}>
                  {g.group}
                </button>
              ))}
            </div>
            {openGroup && (
              <div className="stack" style={{ gap: 4, marginTop: 5 }}>
                {(suggestions.find((g) => g.group === openGroup)?.items ?? []).map((q, i) => (
                  <button key={i} className="btn sm" style={{ textAlign: "left", justifyContent: "flex-start", whiteSpace: "normal", fontSize: 10.5, padding: "4px 8px" }}
                          disabled={busy} onClick={() => void send(q)}>{q}</button>
                ))}
              </div>
            )}
          </div>
        )}
        {turns.length === 0 && <p className="usage">Pick a group above, or ask in your own words. Numbers come from the loaded ledger model, never from me - and every answer ships with the screen&apos;s context attached.</p>}
        {!showAll && turns.length > VISIBLE && (
          <button className="fv-refresh" style={{ display: "block", margin: "4px auto" }}
                  onClick={() => setShowAll(true)}
                  title="Show the earlier turns of this conversation">
            {turns.length - VISIBLE} earlier message{turns.length - VISIBLE === 1 ? "" : "s"} hidden - show
          </button>
        )}
        {(showAll ? turns : turns.slice(-VISIBLE)).map((t, i) => t.role === "user"
          ? <div key={i} className="fv-m fv-u">{t.text}</div>
          : <div key={i} className="fv-m">{t.text.split("\n").map((line, j) => line.startsWith("- ")
              ? <li key={j}>{line.slice(2)}</li> : <p key={j} style={{ margin: 0 }}>{line}</p>)}
              {t.table && (
                <div style={{ overflowX: "auto", marginTop: 6 }}>
                  <table className="table" style={{ fontSize: 10.5 }}>
                    <thead><tr>{t.table.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
                    <tbody>{t.table.rows.map((row, ri) => <tr key={ri}>{row.map((cell, ci) => <td key={ci}>{cell}</td>)}</tr>)}</tbody>
                  </table>
                </div>
              )}
              {t.chart && (
                <figure style={{ margin: "8px 0 0" }}>
                  <figcaption className="micro muted" style={{ fontSize: 10, marginBottom: 4 }}>{t.chart.title}</figcaption>
                  <HBars rows={t.chart.items.map((it) => ({ label: it.label, value: it.value }))} fmt={(v) => v.toLocaleString("en-US")} />
                </figure>
              )}
              {t.demo && <div className="fv-upd">Demo mode: connect a Claude key for live answers.</div>}
            </div>)}
        {busy && <div className="usage">Thinking...</div>}
        {error && <div className="fv-rej">{error}</div>}
      </div>
      <div className="fv-box">
        <textarea className="input" rows={3} maxLength={4000} disabled={busy} value={text}
                  placeholder="Ask about this screen - or describe the solution you want to design"
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(text); } }} />
        <button className="btn primary" disabled={busy || text.trim().length < 3} onClick={() => void send(text)}>{busy ? "Working..." : "Send"}</button>
      </div>
    </aside>
  );
}
